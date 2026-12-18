import { randomUUID } from 'node:crypto'
import 'dotenv/config'
import cors from 'cors'
import express from 'express'
import type { ScanJob } from '../../shared/types.js'
import { getScan, initializeDatabase, insertScan, listScans, updateScan, pool } from './db.js'
import { runAccessibilityScan } from './scanner.js'
import { assertPublicUrl, UnsafeUrlError } from './urlSafety.js'

const app = express()
const port = Number(process.env.PORT ?? 4173)
const host = process.env.HOST ?? '127.0.0.1'
const maxConcurrentScans = 2
const maxStoredJobs = 40
const jobs = new Map<string, ScanJob>()
let activeScans = 0

app.disable('x-powered-by')
const allowedOrigins = process.env.FRONTEND_ORIGIN?.split(',').map((origin) => origin.trim()).filter(Boolean) ?? []
app.use(cors({ origin: allowedOrigins.length > 0 ? allowedOrigins : false }))
app.use(express.json({ limit: '16kb' }))

app.get('/api/health', (_request, response) => {
  response.json({ status: 'ok', database: 'connected' })
})

app.get('/api/scans', async (_request, response) => {
  response.json(await listScans())
})

app.post('/api/scans', async (request, response) => {
  const submittedUrl = request.body?.url
  if (typeof submittedUrl !== 'string') {
    response.status(400).json({ message: 'A website URL is required.' })
    return
  }
  if (activeScans >= maxConcurrentScans) {
    response.status(429).json({ message: 'The scanner is busy. Please try again in a moment.' })
    return
  }

  activeScans += 1
  try {
    const target = await assertPublicUrl(submittedUrl)
    const job: ScanJob = {
      id: randomUUID(),
      url: target.toString(),
      status: 'queued',
      progress: 0,
      createdAt: new Date().toISOString(),
      issues: [],
      logs: [],
    }
    await insertScan(job)
    jobs.set(job.id, job)
    void runAccessibilityScan(job).then(() => updateScan(job)).catch(async (error: unknown) => {
      const message = error instanceof Error ? error.message : 'Could not save the scan report.'
      console.error(`Scan ${job.id} could not be saved:`, error)
      job.status = 'failed'
      job.error = `The scan could not be saved to the database: ${message}`
      job.logs.push({ time: new Date().toISOString(), level: 'error', message: job.error })
      try {
        await updateScan(job)
      } catch (saveError) {
        console.error(`Could not persist failure state for scan ${job.id}:`, saveError)
      }
    }).finally(() => {
      activeScans -= 1
      while (jobs.size > maxStoredJobs) {
        const oldestId = jobs.keys().next().value
        if (!oldestId || jobs.get(oldestId)?.status === 'running') break
        jobs.delete(oldestId)
      }
    })
    response.status(202).json(job)
  } catch (error) {
    activeScans -= 1
    if (error instanceof UnsafeUrlError) {
      response.status(400).json({ message: error.message })
      return
    }
    console.error('Could not create scan:', error)
    response.status(503).json({ message: 'Could not save the scan. Check that PostgreSQL is running.' })
  }
})

app.get('/api/scans/:id', async (request, response) => {
  const job = jobs.get(request.params.id) ?? await getScan(request.params.id)
  if (!job) {
    response.status(404).json({ message: 'Scan not found.' })
    return
  }
  response.json(job)
})

app.use((error: unknown, _request: express.Request, response: express.Response, _next: express.NextFunction) => {
  console.error('Unhandled API error:', error)
  response.status(500).json({ message: 'An unexpected server error occurred.' })
})

async function startServer() {
  await initializeDatabase()
  app.listen(port, host, () => {
    console.log(`Accessibility scanner API listening at http://${host}:${port}`)
  })
}

void startServer().catch(async (error: unknown) => {
  console.error('Could not start the backend:', error)
  await pool.end()
  process.exitCode = 1
})
