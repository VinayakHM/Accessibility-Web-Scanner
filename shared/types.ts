export type Severity = 'critical' | 'serious' | 'moderate' | 'minor' | 'unknown'

export interface ScanNode {
  html: string
  target: string[]
  failureSummary?: string
}

export interface ScanIssue {
  id: string
  impact: Severity
  help: string
  description: string
  helpUrl: string
  tags: string[]
  nodes: ScanNode[]
}

export interface ScanLog {
  time: string
  level: 'info' | 'success' | 'warning' | 'error'
  message: string
}

export interface ScanJob {
  id: string
  url: string
  title?: string
  status: 'queued' | 'running' | 'completed' | 'failed'
  progress: number
  createdAt: string
  durationMs?: number
  issues: ScanIssue[]
  logs: ScanLog[]
  error?: string
}
