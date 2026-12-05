import { Fragment, useMemo, useState } from 'react'
import type { ExplainSecurityFindingRequest, SecurityScanResult } from '../types'
import {
  useFindingExplanation,
  useSecurityTicketAction,
  type ExplainHandler,
  type GenerateTicketHandler,
} from '../useFindingExplanation'
import { SecurityExplanationPanel } from './SecurityExplanationPanel'

interface SourceSecuritySectionProps {
  scan: SecurityScanResult
  label: string
  repository?: string
  onExplainFinding?: ExplainHandler
  onGenerateTicket?: GenerateTicketHandler
}

const SEVERITY_ORDER = ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW'] as const

function formatSeverityLabel(severity: string): string {
  switch (severity) {
    case 'CRITICAL':
      return 'Critical'
    case 'HIGH':
      return 'High'
    case 'MEDIUM':
      return 'Medium'
    case 'LOW':
      return 'Low'
    default:
      return severity
  }
}

function severityBadgeClass(severity: string): string {
  switch (severity) {
    case 'CRITICAL':
      return 'badge-sev-critical'
    case 'HIGH':
      return 'badge-sev-high'
    case 'MEDIUM':
      return 'badge-sev-medium'
    case 'LOW':
      return 'badge-sev-low'
    default:
      return 'badge-muted'
  }
}

function buildGitHubLineUrl(
  repository: string | undefined,
  commitSha: string,
  filePath: string,
  startLine: number,
  endLine: number,
): string | null {
  if (!repository || !commitSha || commitSha === 'sample') {
    return null
  }
  const encodedPath = filePath
    .split('/')
    .map((seg) => encodeURIComponent(seg))
    .join('/')
  const lineHash = endLine > startLine ? `#L${startLine}-L${endLine}` : `#L${startLine}`
  return `https://github.com/${repository}/blob/${commitSha}/${encodedPath}${lineHash}`
}

export function SourceSecuritySection({
  scan,
  label,
  repository,
  onExplainFinding,
  onGenerateTicket,
}: SourceSecuritySectionProps) {
  const [searchQuery, setSearchQuery] = useState('')
  const [severityFilter, setSeverityFilter] = useState('ALL')
  const [categoryFilter, setCategoryFilter] = useState('ALL')
  const [fileFilter, setFileFilter] = useState('ALL')
  const [expandedKeys, setExpandedKeys] = useState<Record<string, boolean>>({})
  const { entries: aiEntries, requestExplanation, retryExplanation } = useFindingExplanation(onExplainFinding)
  const { loadingKey: ticketLoadingKey, errorKey: ticketErrorKey, errorMessage: ticketError, triggerTicket } =
    useSecurityTicketAction(onGenerateTicket)

  const statusLabel =
    scan.status === 'MEASURED'
      ? 'Measured'
      : scan.status === 'PARTIAL'
        ? 'Partial scan'
        : 'Not measured'

  const categories = useMemo(
    () => Array.from(new Set(scan.findings.map((f) => f.category))).sort(),
    [scan.findings],
  )

  const files = useMemo(
    () => Array.from(new Set(scan.findings.map((f) => f.filePath))).sort(),
    [scan.findings],
  )

  const filteredFindings = useMemo(() => {
    const query = searchQuery.trim().toLowerCase()
    return scan.findings.filter((finding) => {
      if (severityFilter !== 'ALL' && finding.severity !== severityFilter) {
        return false
      }
      if (categoryFilter !== 'ALL' && finding.category !== categoryFilter) {
        return false
      }
      if (fileFilter !== 'ALL' && finding.filePath !== fileFilter) {
        return false
      }
      if (!query) {
        return true
      }
      return (
        finding.ruleId.toLowerCase().includes(query) ||
        finding.category.toLowerCase().includes(query) ||
        finding.filePath.toLowerCase().includes(query) ||
        finding.evidence.toLowerCase().includes(query)
      )
    })
  }, [categoryFilter, fileFilter, scan.findings, searchQuery, severityFilter])

  function toggleExpanded(key: string) {
    setExpandedKeys((prev) => ({ ...prev, [key]: !prev[key] }))
  }

  return (
    <section className="card" aria-label="Source code security">
      <div className="draft-header">
        <div>
          <h2>Source Code Security</h2>
          <p className="subtitle">{scan.note}</p>
        </div>
        <div className="stack-pills">
          <span className="badge">{label}</span>
          <span
            className={`badge ${
              scan.status === 'PARTIAL'
                ? 'badge-partial'
                : scan.status === 'NOT_MEASURED'
                  ? 'badge-muted'
                  : ''
            }`}
          >
            {statusLabel}
          </span>
        </div>
      </div>

      <div className="vuln-severity-grid" aria-label="Source security severity counts">
        {SEVERITY_ORDER.map((sev) => (
          <div key={sev} className="dependency-stat-chip">
            <span className="preview-label">{formatSeverityLabel(sev)}</span>
            <strong className="dependency-stat-value">{scan.severityCounts[sev] ?? 0}</strong>
          </div>
        ))}
      </div>

      <div className="vuln-meta-row">
        <span>
          Files scanned: <strong>{scan.scannedFiles}</strong> of{' '}
          <strong>{scan.totalEligibleFiles}</strong> eligible
        </span>
        <span>Heuristic static analysis — findings require human review.</span>
      </div>

      {scan.unsupportedFiles.length > 0 && (
        <div className="warning-banner" role="status">
          <strong>Unsupported language files ({scan.unsupportedFiles.length} shown):</strong>{' '}
          {scan.unsupportedFiles.slice(0, 5).map((path, idx) => (
            <span key={path}>
              {idx > 0 ? ', ' : ''}
              <code>{path}</code>
            </span>
          ))}
          {scan.unsupportedFiles.length > 5 && (
            <span> and {scan.unsupportedFiles.length - 5} more</span>
          )}
        </div>
      )}

      {scan.skippedOrFailedFiles.length > 0 && (
        <div className="warning-banner" role="status">
          <strong>Skipped or unparsed files ({scan.skippedOrFailedFiles.length}):</strong>
          <ul className="evidence-paths">
            {scan.skippedOrFailedFiles.map((entry) => (
              <li key={entry.filePath}>
                <code>{entry.filePath}</code> — {entry.reason}
              </li>
            ))}
          </ul>
        </div>
      )}

      {scan.findings.length > 0 ? (
        <>
          <div className="dependency-filters">
            <label className="dependency-filter-field dependency-search-field">
              <span className="preview-label">Search</span>
              <input
                type="search"
                aria-label="Search security findings"
                placeholder="Search rule ID, category, file, or evidence..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </label>

            <label className="dependency-filter-field">
              <span className="preview-label">Severity</span>
              <select
                aria-label="Filter security findings by severity"
                value={severityFilter}
                onChange={(e) => setSeverityFilter(e.target.value)}
              >
                <option value="ALL">All severities</option>
                {SEVERITY_ORDER.map((sev) => (
                  <option key={sev} value={sev}>
                    {formatSeverityLabel(sev)}
                  </option>
                ))}
              </select>
            </label>

            <label className="dependency-filter-field">
              <span className="preview-label">Category</span>
              <select
                aria-label="Filter security findings by category"
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
              >
                <option value="ALL">All categories</option>
                {categories.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </label>

            <label className="dependency-filter-field">
              <span className="preview-label">File</span>
              <select
                aria-label="Filter security findings by file"
                value={fileFilter}
                onChange={(e) => setFileFilter(e.target.value)}
              >
                <option value="ALL">All files</option>
                {files.map((filePath) => (
                  <option key={filePath} value={filePath}>
                    {filePath}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {filteredFindings.length > 0 ? (
            <div className="table-scroll">
              <table className="dependency-table">
                <thead>
                  <tr>
                    <th scope="col">Severity</th>
                    <th scope="col">Rule & Category</th>
                    <th scope="col">Confidence</th>
                    <th scope="col">File & Line</th>
                    <th scope="col">Details</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredFindings.map((finding, index) => {
                    const rowKey = `${finding.ruleId}:${finding.filePath}:${finding.startLine}:${index}`
                    const isExpanded = Boolean(expandedKeys[rowKey])
                    const explainState = aiEntries[rowKey]
                    const explainReq: ExplainSecurityFindingRequest = {
                      repository: repository ?? '',
                      commitSha: scan.commitSha,
                      findingType: 'SOURCE_CODE',
                      findingId: finding.ruleId,
                      filePath: finding.filePath,
                      startLine: finding.startLine,
                    }
                    const githubUrl = buildGitHubLineUrl(
                      repository,
                      scan.commitSha,
                      finding.filePath,
                      finding.startLine,
                      finding.endLine,
                    )
                    const lineLabel =
                      finding.endLine > finding.startLine
                        ? `L${finding.startLine}–L${finding.endLine}`
                        : `L${finding.startLine}`

                    return (
                      <Fragment key={rowKey}>
                        <tr>
                          <td>
                            <span className={`badge ${severityBadgeClass(finding.severity)}`}>
                              {formatSeverityLabel(finding.severity)}
                            </span>
                          </td>
                          <td>
                            <div className="dependency-version-cell">
                              <strong>{finding.category}</strong>
                              <code className="dependency-declared-note">{finding.ruleId}</code>
                            </div>
                          </td>
                          <td>{finding.confidence}</td>
                          <td>
                            <div className="dependency-version-cell">
                              <code>
                                {finding.filePath}:{lineLabel}
                              </code>
                              {githubUrl && (
                                <a
                                  href={githubUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="dependency-declared-note"
                                >
                                  View on GitHub ({scan.commitSha.slice(0, 7)})
                                </a>
                              )}
                            </div>
                          </td>
                          <td>
                            <div className="stack-pills">
                              <button
                                type="button"
                                className="button-secondary button-compact"
                                aria-expanded={isExpanded}
                                onClick={() => toggleExpanded(rowKey)}
                              >
                                {isExpanded ? 'Hide' : 'Details'}
                              </button>
                              {onExplainFinding && (
                                <button
                                  type="button"
                                  className="button-secondary button-compact"
                                  onClick={() => void requestExplanation(rowKey, explainReq)}
                                >
                                  {explainState?.open && explainState.data
                                    ? 'Hide AI'
                                    : 'Explain with AI'}
                                </button>
                              )}
                              {onGenerateTicket && (
                                <button
                                  type="button"
                                  className="button-primary button-compact"
                                  disabled={ticketLoadingKey !== null}
                                  onClick={() => void triggerTicket(rowKey, explainReq)}
                                >
                                  {ticketLoadingKey === rowKey ? 'Generating…' : 'Generate Fix Ticket'}
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                        {isExpanded && (
                          <tr className="vuln-detail-row">
                            <td colSpan={5}>
                              <div className="vuln-detail-panel">
                                <div>
                                  <strong>Sanitized evidence:</strong>{' '}
                                  <code>{finding.evidence}</code>
                                </div>
                                <p className="vuln-detail-description">
                                  <strong>Impact:</strong> {finding.explanation}
                                </p>
                                <p className="vuln-detail-description">
                                  <strong>Remediation:</strong> {finding.remediation}
                                </p>
                              </div>
                            </td>
                          </tr>
                        )}
                        {explainState?.open && (
                          <tr className="vuln-detail-row">
                            <td colSpan={5}>
                              <SecurityExplanationPanel
                                loading={explainState.loading}
                                error={explainState.error}
                                explanation={explainState.data}
                                onRetry={() => void retryExplanation(rowKey, explainReq)}
                              />
                            </td>
                          </tr>
                        )}
                        {ticketErrorKey === rowKey && ticketError && (
                          <tr className="vuln-detail-row">
                            <td colSpan={5}>
                              <div className="error-banner" role="alert">
                                <div>
                                  <strong>Could not generate fix ticket</strong>
                                  <p>{ticketError}</p>
                                </div>
                                <button
                                  type="button"
                                  className="button-retry"
                                  onClick={() => void triggerTicket(rowKey, explainReq)}
                                >
                                  Retry
                                </button>
                              </div>
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    )
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="empty-questions">
              No security findings match the current search or filters.
            </p>
          )}
        </>
      ) : (
        <p className="empty-questions">
          {scan.scannedFiles > 0
            ? `No potential security issues detected across ${scan.scannedFiles} scanned file(s).`
            : 'No eligible source or configuration files were available to scan.'}
        </p>
      )}
    </section>
  )
}
