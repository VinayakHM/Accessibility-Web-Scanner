import 'dotenv/config'
import { setTimeout as delay } from 'node:timers/promises'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { Pool, type QueryResultRow } from 'pg'
import type { ScanJob } from '../../shared/types.js'

interface ScanRow extends QueryResultRow {
  id: string
  url: string
  title: string | null
  status: ScanJob['status']
  progress: number
  created_at: Date
  duration_ms: number | null
  issues: ScanJob['issues']
  logs: ScanJob['logs']
  error: string | null
}

export interface ScanReportSummary {
  id: string
  url: string
  title?: string
  status: ScanJob['status']
  progress: number
  createdAt: string
  durationMs?: number
  issueCount: number
}

export const pool = new Pool({
  connectionString: process.env.DATABASE_URL
    ?? 'postgresql://scanner:local_scanner_password@127.0.0.1:5432/accessibility_scanner',
})

function mapScan(row: ScanRow): ScanJob {
  return {
    id: row.id,
    url: row.url,
    ...(row.title ? { title: row.title } : {}),
    status: row.status,
    progress: row.progress,
    createdAt: row.created_at.toISOString(),
    ...(row.duration_ms !== null ? { durationMs: row.duration_ms } : {}),
    issues: row.issues,
    logs: row.logs,
    ...(row.error ? { error: row.error } : {}),
  }
}

export async function initializeDatabase() {
  const backendRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
  const migration = await readFile(path.join(backendRoot, 'migrations', '001_create_scans.sql'), 'utf8')

  for (let attempt = 1; ; attempt += 1) {
    try {
      await pool.query('SELECT 1')
      break
    } catch (error) {
      if (attempt >= 10) throw error
      await delay(1000)
    }
  }

  await pool.query(migration)
  await pool.query(
    `UPDATE scans
     SET status = 'failed',
         error = 'The server restarted while this scan was running.',
         progress = 0
     WHERE status IN ('queued', 'running')`,
  )
}

export async function insertScan(job: ScanJob) {
  await pool.query(
    `INSERT INTO scans (id, url, title, status, progress, created_at, duration_ms, issues, logs, error)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9::jsonb, $10)`,
    [
      job.id,
      job.url,
      job.title ?? null,
      job.status,
      job.progress,
      job.createdAt,
      job.durationMs ?? null,
      JSON.stringify(job.issues),
      JSON.stringify(job.logs),
      job.error ?? null,
    ],
  )
}

export async function updateScan(job: ScanJob) {
  await pool.query(
    `UPDATE scans
     SET url = $2, title = $3, status = $4, progress = $5, duration_ms = $6,
         issues = $7::jsonb, logs = $8::jsonb, error = $9
     WHERE id = $1`,
    [
      job.id,
      job.url,
      job.title ?? null,
      job.status,
      job.progress,
      job.durationMs ?? null,
      JSON.stringify(job.issues),
      JSON.stringify(job.logs),
      job.error ?? null,
    ],
  )
}

export async function listScans(): Promise<ScanReportSummary[]> {
  const result = await pool.query<ScanRow & { issue_count: number }>(
    `SELECT id, url, title, status, progress, created_at, duration_ms,
            COALESCE((SELECT SUM(jsonb_array_length(issue->'nodes'))::integer
                      FROM jsonb_array_elements(issues) AS issue), 0)::integer AS issue_count,
            issues, logs, error
     FROM scans
     ORDER BY created_at DESC
     LIMIT 100`,
  )

  return result.rows.map((row) => ({
    id: row.id,
    url: row.url,
    ...(row.title ? { title: row.title } : {}),
    status: row.status,
    progress: row.progress,
    createdAt: row.created_at.toISOString(),
    ...(row.duration_ms !== null ? { durationMs: row.duration_ms } : {}),
    issueCount: row.issue_count,
  }))
}

export async function getScan(id: string): Promise<ScanJob | null> {
  const result = await pool.query<ScanRow>('SELECT * FROM scans WHERE id = $1', [id])
  return result.rows[0] ? mapScan(result.rows[0]) : null
}
