import AxeBuilder from '@axe-core/playwright'
import { chromium } from 'playwright'
import type { ScanIssue, ScanJob, ScanLog } from '../../shared/types.js'
import { assertPublicUrl } from './urlSafety.js'

const pageTimeoutMs = 30_000
const axeTimeoutMs = 25_000
const maxPageRequests = 250

async function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  let timeout: ReturnType<typeof setTimeout> | undefined
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timeout = setTimeout(() => reject(new Error(`Accessibility analysis timed out after ${timeoutMs / 1000} seconds.`)), timeoutMs)
      }),
    ])
  } finally {
    if (timeout) clearTimeout(timeout)
  }
}

function addLog(job: ScanJob, level: ScanLog['level'], message: string) {
  job.logs.push({ time: new Date().toISOString(), level, message })
}

function toIssue(issue: Awaited<ReturnType<AxeBuilder['analyze']>>['violations'][number]): ScanIssue {
  return {
    id: issue.id,
    impact: issue.impact ?? 'unknown',
    help: issue.help,
    description: issue.description,
    helpUrl: issue.helpUrl,
    tags: issue.tags,
    nodes: issue.nodes.map((node) => ({
      html: node.html,
      target: node.target.map((target) => Array.isArray(target) ? target.join(' ') : target),
      ...(node.failureSummary ? { failureSummary: node.failureSummary } : {}),
    })),
  }
}

export async function runAccessibilityScan(job: ScanJob): Promise<void> {
  const startedAt = Date.now()
  let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined

  try {
    job.status = 'running'
    job.progress = 8
    addLog(job, 'info', 'Validating the website address and resolving its public network address.')
    const target = await assertPublicUrl(job.url)
    job.url = target.toString()

    addLog(job, 'info', 'Launching an isolated Chromium browser.')
    browser = await chromium.launch({ headless: true })
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      locale: 'en-US',
      serviceWorkers: 'block',
    })
    const page = await context.newPage()
    page.setDefaultNavigationTimeout(pageTimeoutMs)
    page.setDefaultTimeout(10_000)

    let requestCount = 0
    let blockedRequests = 0
    await page.route('**/*', async (route) => {
      const requestUrl = route.request().url()
      if (requestUrl.startsWith('data:') || requestUrl.startsWith('blob:') || requestUrl.startsWith('about:')) {
        await route.continue()
        return
      }
      if (!requestUrl.startsWith('http://') && !requestUrl.startsWith('https://')) {
        blockedRequests += 1
        await route.abort('blockedbyclient')
        return
      }

      requestCount += 1
      if (requestCount > maxPageRequests) {
        blockedRequests += 1
        await route.abort('blockedbyclient')
        return
      }

      try {
        await assertPublicUrl(requestUrl)
        await route.continue()
      } catch {
        blockedRequests += 1
        await route.abort('blockedbyclient')
      }
    })

    job.progress = 22
    addLog(job, 'info', 'Loading the page (maximum wait: 30 seconds).')
    const response = await page.goto(target.toString(), { waitUntil: 'domcontentloaded', timeout: pageTimeoutMs })
    if (!response) {
      throw new Error('The page did not return a response. It may have redirected to a blocked address.')
    }
    job.progress = 65
    job.title = await page.title()
    if (response.status() >= 400) {
      addLog(job, 'warning', `The page returned HTTP ${response.status()}; scanning the rendered response.`)
    } else {
      addLog(job, 'success', 'Page loaded. Running automated WCAG and best-practice checks.')
    }

    await page.waitForTimeout(700)
    const axeResult = await withTimeout(
      new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'])
        .analyze(),
      axeTimeoutMs,
    )

    job.issues = axeResult.violations.map(toIssue)
    if (blockedRequests > 0) {
      addLog(job, 'warning', `${blockedRequests} request(s) to local or unsafe network addresses were blocked.`)
    }
    addLog(job, 'success', `Accessibility checks finished. ${job.issues.reduce((total, issue) => total + issue.nodes.length, 0)} affected element(s) found across ${job.issues.length} rule(s).`)
    job.progress = 100
    job.durationMs = Date.now() - startedAt
    job.status = 'completed'
  } catch (error) {
    const message = error instanceof Error ? error.message : 'An unexpected error occurred while scanning.'
    job.error = message
    job.durationMs = Date.now() - startedAt
    job.status = 'failed'
    addLog(job, 'error', message)
  } finally {
    if (browser) await browser.close().catch((error: unknown) => {
      const message = error instanceof Error ? error.message : 'Unknown browser shutdown error.'
      addLog(job, 'warning', `Browser cleanup failed: ${message}`)
    })
  }
}
