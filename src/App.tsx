import { useEffect, useMemo, useRef, useState } from 'react'
import type { ScanJob, ScanIssue, Severity } from '../shared/types'
import './App.css'

type ScanTab = 'summary' | 'issues' | 'logs'

interface ScanReportSummary {
  id: string
  url: string
  title?: string
  status: ScanJob['status']
  progress: number
  createdAt: string
  durationMs?: number
  issueCount: number
}

const severityOrder: Severity[] = ['critical', 'serious', 'moderate', 'minor', 'unknown']
const severityLabels: Record<Severity, string> = {
  critical: 'Critical',
  serious: 'Serious',
  moderate: 'Moderate',
  minor: 'Minor',
  unknown: 'Needs review',
}
const emptyIssues: ScanIssue[] = []

function App() {
  const [url, setUrl] = useState('')
  const [job, setJob] = useState<ScanJob | null>(null)
  const [showReports, setShowReports] = useState(false)
  const [reports, setReports] = useState<ScanReportSummary[]>([])
  const [loadingReports, setLoadingReports] = useState(false)
  const [activeTab, setActiveTab] = useState<ScanTab>('summary')
  const [view, setView] = useState<'split' | 'table'>('split')
  const [selectedIssueId, setSelectedIssueId] = useState<string | null>(null)
  const [filterSeverity, setFilterSeverity] = useState<Severity | 'all'>('all')
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const pollingTimer = useRef<number | null>(null)

  useEffect(() => () => {
    if (pollingTimer.current !== null) window.clearTimeout(pollingTimer.current)
  }, [])

  const issues = job?.issues ?? emptyIssues
  const selectedIssue = issues.find((issue) => issue.id === selectedIssueId) ?? issues[0] ?? null
  const counts = useMemo(() => {
    const result: Record<Severity, number> = {
      critical: 0,
      serious: 0,
      moderate: 0,
      minor: 0,
      unknown: 0,
    }
    for (const issue of issues) {
      result[issue.impact] += issue.nodes.length
    }
    return result
  }, [issues])

  async function pollJob(id: string) {
    try {
      const response = await fetch(`/api/scans/${id}`)
      const data = await response.json() as ScanJob & { message?: string }
      if (!response.ok) throw new Error(data.message ?? 'Could not load scan status.')
      setJob(data)
      if (data.status === 'queued' || data.status === 'running') {
        pollingTimer.current = window.setTimeout(() => void pollJob(id), 1200)
      } else {
        setSubmitting(false)
        if (data.status === 'completed') {
          setSelectedIssueId(data.issues[0]?.id ?? null)
          setActiveTab('summary')
        }
      }
    } catch (pollError) {
      setSubmitting(false)
      setError(pollError instanceof Error ? pollError.message : 'Could not load scan status.')
    }
  }

  async function openSavedReports() {
    setShowReports(true)
    setError('')
    setLoadingReports(true)
    try {
      const response = await fetch('/api/scans')
      const data = await response.json() as ScanReportSummary[] & { message?: string }
      if (!response.ok) throw new Error(data.message ?? 'Could not load saved reports.')
      setReports(data)
    } catch (reportsError) {
      setError(reportsError instanceof Error ? reportsError.message : 'Could not load saved reports.')
    } finally {
      setLoadingReports(false)
    }
  }

  async function openSavedReport(id: string) {
    setError('')
    try {
      const response = await fetch(`/api/scans/${id}`)
      const data = await response.json() as ScanJob & { message?: string }
      if (!response.ok) throw new Error(data.message ?? 'Could not open this report.')
      setJob(data)
      setShowReports(false)
      setSelectedIssueId(data.issues[0]?.id ?? null)
      setActiveTab('summary')
      if (pollingTimer.current !== null) window.clearTimeout(pollingTimer.current)
      if (data.status === 'queued' || data.status === 'running') {
        setSubmitting(true)
        void pollJob(data.id)
      } else {
        setSubmitting(false)
      }
    } catch (reportError) {
      setError(reportError instanceof Error ? reportError.message : 'Could not open this report.')
    }
  }

  async function startScan(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    setSubmitting(true)
    setJob(null)
    setShowReports(false)
    setSelectedIssueId(null)
    setActiveTab('summary')
    if (pollingTimer.current !== null) window.clearTimeout(pollingTimer.current)

    try {
      const response = await fetch('/api/scans', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url }),
      })
      const data = await response.json() as ScanJob & { message?: string }
      if (!response.ok) throw new Error(data.message ?? 'Could not start the scan.')
      setJob(data)
      void pollJob(data.id)
    } catch (scanError) {
      setSubmitting(false)
      setError(scanError instanceof Error ? scanError.message : 'Could not start the scan.')
    }
  }

  const isScanning = submitting && (!job || job.status === 'queued' || job.status === 'running')
  const score = Math.max(0, 100 - counts.critical * 12 - counts.serious * 6 - counts.moderate * 3 - counts.minor)
  const totalNodes = Object.values(counts).reduce((sum, count) => sum + count, 0)
  const groupedIssues = useMemo(() => {
    const filtered = issues.filter((issue) => filterSeverity === 'all' || issue.impact === filterSeverity)
    return [...filtered].sort((a, b) => severityOrder.indexOf(a.impact) - severityOrder.indexOf(b.impact))
  }, [issues, filterSeverity])

  return (
    <div className="app-shell">
      <header className="topbar">
        <a className="brand" href="/" aria-label="Clearpath home">
          <span className="brand-mark" aria-hidden="true">C</span>
          <span>clearpath<span className="brand-light"> accessibility</span></span>
        </a>
        <div className="topbar-right">
          <span className="plan-tag">FREE SCAN</span>
          <button className="avatar" type="button" aria-label="Account">V</button>
        </div>
      </header>

      <div className="workspace">
        <aside className="sidebar" aria-label="Main navigation">
          <div className="workspace-label">WORKSPACE</div>
          <button className={`nav-item ${!showReports ? 'active' : ''}`} type="button" onClick={() => setShowReports(false)}><span className="nav-icon">◉</span>Website scanner</button>
          <button className={`nav-item ${showReports ? 'active' : ''}`} type="button" onClick={() => void openSavedReports()}><span className="nav-icon">▤</span>Saved reports</button>
          <div className="sidebar-divider" />
          <div className="sidebar-help">
            <span className="help-icon">?</span>
            <strong>Scanning your first site?</strong>
            <p>Run a scan to find common accessibility barriers and get actionable guidance.</p>
            <a href="https://www.w3.org/WAI/standards-guidelines/wcag/" target="_blank" rel="noreferrer">About WCAG <span aria-hidden="true">↗</span></a>
          </div>
          <div className="sidebar-foot">Built for better web experiences</div>
        </aside>

        <main className="main-content">
          {!job && !showReports && (
            <section className="welcome-panel">
              <div className="eyebrow"><span className="eyebrow-dot" /> ACCESSIBILITY CHECKUP</div>
              <h1>Make your website<br /><span>work for everyone.</span></h1>
              <p className="welcome-copy">Find accessibility issues, understand what they mean, and see where to start fixing them.</p>
              <form className="scan-form" onSubmit={(event) => void startScan(event)}>
                <label htmlFor="website-url">Website URL</label>
                <div className="url-control">
                  <span className="url-prefix" aria-hidden="true">↗</span>
                  <input
                    id="website-url"
                    type="text"
                    inputMode="url"
                    autoComplete="url"
                    placeholder="https://yourwebsite.com"
                    value={url}
                    onChange={(event) => setUrl(event.target.value)}
                    required
                    aria-describedby="scan-help"
                  />
                  <button type="submit" disabled={isScanning || !url.trim()}>
                    {isScanning ? <><span className="spinner" /> Scanning</> : <>Scan website <span aria-hidden="true">→</span></>}
                  </button>
                </div>
                <div className="form-foot" id="scan-help">
                  <span><span className="tiny-check">✓</span> One page per scan</span>
                  <span><span className="tiny-check">✓</span> No account required</span>
                  <span><span className="tiny-check">✓</span> WCAG 2.2 checks</span>
                </div>
                {error && <p className="form-error" role="alert">{error}</p>}
              </form>

              {isScanning && (
                <div className="scan-progress" role="status" aria-live="polite">
                  <div className="progress-heading"><span className="spinner blue" /> Starting a secure browser session<span>5%</span></div>
                  <div className="progress-track"><div style={{ width: '5%' }} /></div>
                  <p>Validating your website address...</p>
                </div>
              )}
              <div className="intro-cards">
                <article className="intro-card"><span className="card-icon purple">◌</span><div><h2>Clear findings</h2><p>Issues grouped by severity, with affected elements and selectors.</p></div></article>
                <article className="intro-card"><span className="card-icon green">↗</span><div><h2>Actionable guidance</h2><p>Understand why each issue matters and how to address it.</p></div></article>
                <article className="intro-card"><span className="card-icon orange">✓</span><div><h2>Human-friendly</h2><p>Automated checks are a starting point, not a compliance guarantee.</p></div></article>
              </div>
            </section>
          )}

          {showReports && (
            <section className="report-list-page">
              <div className="breadcrumb"><button type="button" onClick={() => setShowReports(false)}>Website scanner</button><span>›</span><span>Saved reports</span></div>
              <div className="report-heading">
                <div><p className="eyebrow">YOUR SCANS</p><h1 className="report-title">Saved reports</h1><p className="report-list-subtitle">Reports are stored in PostgreSQL and remain available after restarts.</p></div>
                <button className="new-scan-button" type="button" onClick={() => { setJob(null); setShowReports(false) }}>＋ New scan</button>
              </div>
              {error && <p className="form-error" role="alert">{error}</p>}
              <section className="report-list-card" aria-label="Saved scan reports">
                <div className="report-list-header"><strong>SCAN REPORTS</strong><span>{reports.length} {reports.length === 1 ? 'report' : 'reports'}</span></div>
                {loadingReports ? <p className="report-list-message" role="status">Loading reports...</p> : reports.length === 0 ? (
                  <div className="report-list-empty"><span>▤</span><strong>No reports yet</strong><p>Run a website scan and its report will appear here.</p><button className="text-button" type="button" onClick={() => { setJob(null); setShowReports(false) }}>Start a scan →</button></div>
                ) : reports.map((report) => (
                  <button className="report-list-item" type="button" key={report.id} onClick={() => void openSavedReport(report.id)}>
                    <span className={`status-dot ${report.status}`} />
                    <span className="report-list-name"><strong>{report.title || new URL(report.url).hostname}</strong><small>{report.url}</small></span>
                    <span className={`report-status ${report.status}`}>{report.status === 'completed' ? `${report.issueCount} issues` : report.status}</span>
                    <time>{new Date(report.createdAt).toLocaleString()}</time>
                    <span className="issue-chevron">›</span>
                  </button>
                ))}
              </section>
            </section>
          )}

          {job && !showReports && (
            <section className="report">
              <div className="breadcrumb"><button type="button" onClick={() => { setJob(null); setError('') }}>Website scanner</button><span>›</span><span>Scan report</span></div>
              <div className="report-heading">
                <div>
                  <p className="eyebrow">SCAN REPORT</p>
                  <h1 className="report-title">{job.title || new URL(job.url).hostname}</h1>
                  <p className="report-url"><span className={`status-dot ${job.status}`} />{job.url}<span className="meta-separator">·</span>{new Date(job.createdAt).toLocaleString()}</p>
                </div>
                <button className="new-scan-button" type="button" onClick={() => { setJob(null); setError('') }}>＋ New scan</button>
              </div>
              <nav className="report-tabs" aria-label="Scan report sections">
                {(['summary', 'issues', 'logs'] as ScanTab[]).map((tab) => (
                  <button key={tab} type="button" className={activeTab === tab ? 'selected' : ''} onClick={() => setActiveTab(tab)}>
                    {tab === 'summary' ? 'Summary' : tab === 'issues' ? `All issues${job.status === 'completed' ? ` (${totalNodes})` : ''}` : 'Scan logs'}
                  </button>
                ))}
              </nav>

              {(job.status === 'queued' || job.status === 'running') && (
                <div className="report-progress">
                  <div className="progress-heading"><span className="spinner blue" />{job.status === 'queued' ? 'Scan queued' : 'Scanning page'}<span>{job.progress}%</span></div>
                  <div className="progress-track"><div style={{ width: `${job.progress}%` }} /></div>
                </div>
              )}

              {job.status === 'failed' && <div className="error-panel" role="alert"><strong>We couldn’t complete this scan.</strong><p>{job.error}</p><button type="button" onClick={() => { setJob(null); setError('') }}>Try another URL</button></div>}

              {job.status === 'completed' && activeTab === 'summary' && (
                <div className="summary-view">
                  <div className="summary-stats">
                    <article className="score-card">
                      <div className="score-ring" style={{ '--score': `${score}%` } as React.CSSProperties}><span>{score}</span></div>
                      <div><h2>Accessibility health</h2><p>Heuristic score based on automated findings</p><span className="score-note">Not a compliance rating</span></div>
                    </article>
                    <article className="stat-card"><span className="stat-label">ISSUES FOUND</span><strong>{totalNodes}</strong><span>across {issues.length} {issues.length === 1 ? 'rule' : 'rules'}</span></article>
                    <article className="stat-card"><span className="stat-label">PAGE SCANNED</span><strong className="stat-check">✓</strong><span>1 page successfully checked</span></article>
                  </div>
                  <div className="summary-grid">
                    <section className="panel severity-panel">
                      <div className="panel-heading"><div><h2>Issues by severity</h2><p>Elements flagged by automated checks</p></div><button className="text-button" type="button" onClick={() => setActiveTab('issues')}>View all →</button></div>
                      <div className="severity-list">
                        {severityOrder.filter((severity) => severity !== 'unknown').map((severity) => (
                          <div className="severity-row" key={severity}>
                            <span className={`severity-dot ${severity}`} /><span>{severityLabels[severity]}</span><div className="severity-bar"><i className={severity} style={{ width: `${totalNodes ? Math.max(counts[severity] / totalNodes * 100, counts[severity] ? 7 : 0) : 0}%` }} /></div><strong>{counts[severity]}</strong>
                          </div>
                        ))}
                      </div>
                    </section>
                    <section className="panel run-panel">
                      <div className="panel-heading"><div><h2>Scan details</h2><p>What this report checked</p></div><span className="complete-tag">COMPLETE</span></div>
                      <div className="detail-line"><span>Standard</span><strong>WCAG 2.0, 2.1, 2.2</strong></div>
                      <div className="detail-line"><span>Page title</span><strong>{job.title || 'Not detected'}</strong></div>
                      <div className="detail-line"><span>Duration</span><strong>{job.durationMs ? `${(job.durationMs / 1000).toFixed(1)} sec` : '—'}</strong></div>
                      <p className="automated-note">Automated tools can identify many issues, but some checks need a person to review them.</p>
                    </section>
                  </div>
                  {issues.length > 0 && (
                    <section className="panel top-issues">
                      <div className="panel-heading"><div><h2>Start with these findings</h2><p>Highest-impact rules detected on this page</p></div><button className="text-button" type="button" onClick={() => setActiveTab('issues')}>See all issues →</button></div>
                      {groupedIssues.slice(0, 4).map((issue) => <IssueRow key={issue.id} issue={issue} onSelect={() => { setSelectedIssueId(issue.id); setActiveTab('issues') }} />)}
                    </section>
                  )}
                  {issues.length === 0 && <div className="success-panel"><span>✓</span><div><strong>No automated issues found</strong><p>That’s a great start. A manual accessibility review is still recommended.</p></div></div>}
                </div>
              )}

              {job.status === 'completed' && activeTab === 'issues' && (
                <div className={`issues-workspace ${view}`}>
                  <div className="issues-list">
                    <div className="issue-toolbar">
                      <div><strong>{totalNodes}</strong> elements <span className="toolbar-muted">· {issues.length} rules</span></div>
                      <div className="toolbar-actions">
                        <label className="sr-only" htmlFor="severity-filter">Filter by severity</label>
                        <select id="severity-filter" value={filterSeverity} onChange={(event) => setFilterSeverity(event.target.value as Severity | 'all')}>
                          <option value="all">All severities</option>
                          {severityOrder.map((severity) => <option key={severity} value={severity}>{severityLabels[severity]}</option>)}
                        </select>
                        <button className="view-toggle" type="button" onClick={() => setView(view === 'split' ? 'table' : 'split')} aria-label={`Switch to ${view === 'split' ? 'table' : 'split'} view`}>{view === 'split' ? '▤ Table' : '◫ Split'}</button>
                      </div>
                    </div>
                    {groupedIssues.length === 0 && <div className="empty-issues">No findings match this severity filter.</div>}
                    {view === 'split' ? (
                      <div className="issue-groups">
                        {groupedIssues.map((issue) => (
                          <button className={`issue-group ${selectedIssue?.id === issue.id ? 'chosen' : ''}`} key={issue.id} type="button" onClick={() => setSelectedIssueId(issue.id)}>
                            <span className={`severity-dot ${issue.impact}`} />
                            <span className="issue-group-copy"><strong>{issue.help}</strong><small>{issue.id} <span>·</span> {issue.nodes.length} {issue.nodes.length === 1 ? 'element' : 'elements'}</small></span>
                            <span className={`severity-pill ${issue.impact}`}>{severityLabels[issue.impact]}</span>
                            <span className="issue-chevron">›</span>
                          </button>
                        ))}
                      </div>
                    ) : (
                      <div className="table-scroll">
                        <table className="issue-table">
                          <thead><tr><th>RULE / COMPONENT</th><th>SEVERITY</th><th>ELEMENTS</th><th>WCAG TAGS</th></tr></thead>
                          <tbody>
                            {groupedIssues.map((issue) => (
                              <tr key={issue.id} className={selectedIssue?.id === issue.id ? 'chosen' : ''}>
                                <td><button className="table-issue-name" type="button" onClick={() => setSelectedIssueId(issue.id)}><strong>{issue.help}</strong><small>{issue.id}</small></button></td>
                                <td><span className={`severity-pill ${issue.impact}`}>{severityLabels[issue.impact]}</span></td>
                                <td>{issue.nodes.length}</td>
                                <td><div className="wcag-tags">{issue.tags.filter((tag) => tag.startsWith('wcag')).slice(0, 3).map((tag) => <span key={tag}>{tag.toUpperCase()}</span>)}</div></td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                  {view === 'split' && <IssueDetail issue={selectedIssue} />}
                </div>
              )}

              {job.status === 'completed' && activeTab === 'logs' && (
                <section className="panel logs-panel">
                  <div className="panel-heading"><div><h2>Scan activity</h2><p>Events recorded while checking this page</p></div><span className="complete-tag">1 PAGE</span></div>
                  <div className="log-table">
                    <div className="log-head"><span>TIME</span><span>STATUS</span><span>ACTIVITY</span></div>
                    {job.logs.map((log, index) => <div className="log-row" key={`${log.time}-${index}`}><time>{new Date(log.time).toLocaleTimeString()}</time><span className={`log-status ${log.level}`}>{log.level}</span><span>{log.message}</span></div>)}
                  </div>
                </section>
              )}
            </section>
          )}
          <footer className="main-footer"><span>Clearpath · Accessible experiences start with awareness</span><span>Powered by axe-core</span></footer>
        </main>
      </div>
    </div>
  )
}

function IssueRow({ issue, onSelect }: { issue: ScanIssue; onSelect: () => void }) {
  return (
    <button className="issue-row" type="button" onClick={onSelect}>
      <span className={`severity-dot ${issue.impact}`} />
      <span className="issue-row-name">{issue.help}<small>{issue.id}</small></span>
      <span className={`severity-pill ${issue.impact}`}>{severityLabels[issue.impact]}</span>
      <span className="issue-count">{issue.nodes.length} {issue.nodes.length === 1 ? 'element' : 'elements'}</span>
      <span className="issue-chevron">›</span>
    </button>
  )
}

function IssueDetail({ issue }: { issue: ScanIssue | null }) {
  if (!issue) {
    return <aside className="issue-detail empty-detail"><span className="detail-spark">✳</span><strong>Select an issue to see details</strong><p>Review the rule, affected elements, and recommended next steps here.</p></aside>
  }
  return (
    <aside className="issue-detail">
      <div className="detail-topline"><span className={`severity-pill ${issue.impact}`}>{severityLabels[issue.impact]}</span><span>{issue.nodes.length} affected {issue.nodes.length === 1 ? 'element' : 'elements'}</span></div>
      <h2>{issue.help}</h2>
      <p className="detail-description">{issue.description}</p>
      <a className="learn-link" href={issue.helpUrl} target="_blank" rel="noreferrer">Learn about this rule <span aria-hidden="true">↗</span></a>
      <div className="detail-divider" />
      <h3>Affected elements</h3>
      <p className="detail-caption">Use the selector to locate this element in your page.</p>
      {issue.nodes.slice(0, 8).map((node, index) => (
        <div className="element-card" key={`${node.target.join('|')}-${index}`}>
          <div className="element-label">ELEMENT {index + 1}<span>{node.target[0] || 'Page element'}</span></div>
          <pre><code>{node.html}</code></pre>
          {node.failureSummary && <p>{node.failureSummary}</p>}
        </div>
      ))}
      {issue.nodes.length > 8 && <p className="more-elements">And {issue.nodes.length - 8} more affected elements.</p>}
      <div className="detail-callout"><span>i</span><p>Automated results need context. Confirm that the finding is an issue in your page before making changes.</p></div>
    </aside>
  )
}

export default App
