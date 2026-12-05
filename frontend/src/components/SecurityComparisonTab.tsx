import { useMemo, useState } from 'react'
import { compareSecuritySnapshots } from '../comparison'
import type {
  ExplainSecurityFindingRequest,
  RepositoryInspectResponse,
  SecurityComparisonFinding,
} from '../types'
import { useSecurityTicketAction, type GenerateTicketHandler } from '../useFindingExplanation'

interface SecurityComparisonTabProps {
  snapshots: RepositoryInspectResponse[]
  baselineCommitSha: string | null
  onSelectBaselineBySha?: (sha: string) => void
  onTrySampleSecurityTrend?: () => void
  onGenerateTicket?: GenerateTicketHandler
}

const SEVERITIES = ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW', 'UNKNOWN'] as const

function formatSeverityLabel(sev: string): string {
  switch (sev.toUpperCase()) {
    case 'CRITICAL':
      return 'Critical'
    case 'HIGH':
      return 'High'
    case 'MEDIUM':
      return 'Medium'
    case 'LOW':
      return 'Low'
    default:
      return 'Unknown'
  }
}

function severityBadgeClass(sev: string): string {
  switch (sev.toUpperCase()) {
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

function statusBadgeLabel(status: string): string {
  switch (status) {
    case 'NEW':
      return 'New'
    case 'RESOLVED':
      return 'Resolved'
    case 'UNCHANGED':
      return 'Unchanged'
    case 'INDETERMINATE':
      return 'Indeterminate'
    case 'TARGET_ONLY':
      return 'Target only'
    case 'BASELINE_ONLY':
      return 'Baseline only'
    case 'SHARED':
      return 'Shared'
    default:
      return status
  }
}

function statusBadgeClass(status: string): string {
  switch (status) {
    case 'NEW':
    case 'TARGET_ONLY':
      return 'badge-sev-high'
    case 'RESOLVED':
      return 'badge-sev-low'
    case 'INDETERMINATE':
      return 'badge-partial'
    default:
      return 'badge-muted'
  }
}

function formatScoreDelta(delta: number | null): string {
  if (delta === null) {
    return 'Not comparable'
  }
  if (delta > 0) {
    return `+${delta} points`
  }
  if (delta < 0) {
    return `${delta} points`
  }
  return '0 points'
}

function formatPercentPointDelta(delta: number | null): string {
  if (delta === null) {
    return 'Not comparable'
  }
  if (delta > 0) {
    return `+${delta} pp`
  }
  if (delta < 0) {
    return `${delta} pp`
  }
  return '0 pp'
}

export function SecurityComparisonTab({
  snapshots,
  baselineCommitSha,
  onSelectBaselineBySha,
  onTrySampleSecurityTrend,
  onGenerateTicket,
}: SecurityComparisonTabProps) {
  const [selectedTargetSha, setSelectedTargetSha] = useState<string | null>(null)
  const [statusFilter, setStatusFilter] = useState<string>('ALL')
  const { loadingKey: ticketLoadingKey, errorKey: ticketErrorKey, errorMessage: ticketError, triggerTicket } =
    useSecurityTicketAction(onGenerateTicket)

  const baseline =
    snapshots.find((s) => s.commitSha === baselineCommitSha) ?? snapshots[0] ?? null
  const nonBaselineSnapshots = snapshots.filter((s) => s.commitSha !== baseline?.commitSha)
  const target =
    nonBaselineSnapshots.find((s) => s.commitSha === selectedTargetSha) ??
    nonBaselineSnapshots[nonBaselineSnapshots.length - 1] ??
    null

  const comparison = useMemo(() => {
    if (!baseline || !target) {
      return null
    }
    return compareSecuritySnapshots(baseline, target, snapshots)
  }, [baseline, target, snapshots])

  const filteredFindings = useMemo(() => {
    if (!comparison) {
      return []
    }
    if (statusFilter === 'ALL') {
      return comparison.findings
    }
    return comparison.findings.filter((f) => f.status === statusFilter)
  }, [comparison, statusFilter])

  if (!baseline || !target || !comparison) {
    return (
      <section className="card" aria-label="Security comparison">
        <div className="draft-header">
          <div>
            <h2>Security Comparison</h2>
            <p className="subtitle">
              Add at least two analyzed repository snapshots to compare risk scores, severity distributions, and findings.
            </p>
          </div>
          {onTrySampleSecurityTrend && (
            <button
              type="button"
              className="button-secondary"
              onClick={onTrySampleSecurityTrend}
            >
              Try sample security trend (3 commits)
            </button>
          )}
        </div>
      </section>
    )
  }

  const filterOptions = comparison.sameRepository
    ? [
        { value: 'ALL', label: 'All findings' },
        { value: 'NEW', label: 'New' },
        { value: 'RESOLVED', label: 'Resolved' },
        { value: 'UNCHANGED', label: 'Unchanged' },
        { value: 'INDETERMINATE', label: 'Indeterminate' },
      ]
    : [
        { value: 'ALL', label: 'All findings' },
        { value: 'TARGET_ONLY', label: 'Target only' },
        { value: 'BASELINE_ONLY', label: 'Baseline only' },
        { value: 'SHARED', label: 'Shared' },
      ]

  function buildTicketRequest(finding: SecurityComparisonFinding): ExplainSecurityFindingRequest {
    const useTarget = finding.status !== 'RESOLVED' && finding.status !== 'BASELINE_ONLY'
    const sourceSnap = useTarget ? target! : baseline!
    const files = useTarget ? finding.targetFiles : finding.baselineFiles
    const line = useTarget ? finding.targetLine : finding.baselineLine
    return {
      repository: sourceSnap.repository,
      commitSha: sourceSnap.commitSha,
      findingType: finding.findingType === 'DEPENDENCY' ? 'DEPENDENCY' : 'SOURCE_CODE',
      findingId: finding.id,
      filePath: files[0] ?? null,
      startLine: line,
      packageName: finding.packageName,
    }
  }

  return (
    <div className="layout" aria-label="Security comparison">
      <section className="card">
        <div className="draft-header">
          <div>
            <h2>Security Comparison</h2>
            <p className="subtitle">
              {comparison.sameRepository
                ? `Comparing two commit snapshots of ${comparison.baselineRepository}.`
                : `Cross-repository comparison (${comparison.baselineRepository} vs ${comparison.targetRepository}). Findings are shown as snapshot differences rather than newly introduced or resolved.`}
            </p>
          </div>
          <div className="stack-pills">
            <span className="badge">
              {comparison.sameRepository ? 'Same repository' : 'Cross-repository'}
            </span>
            {onTrySampleSecurityTrend && (
              <button
                type="button"
                className="button-secondary button-compact"
                onClick={onTrySampleSecurityTrend}
              >
                Try sample security trend (3 commits)
              </button>
            )}
          </div>
        </div>

        <div className="dependency-filters">
          {onSelectBaselineBySha && (
            <label className="dependency-filter-field">
              <span className="preview-label">Baseline Snapshot</span>
              <select
                aria-label="Select security baseline snapshot"
                value={baseline.commitSha}
                onChange={(e) => onSelectBaselineBySha(e.target.value)}
              >
                {snapshots.map((snap) => (
                  <option key={snap.commitSha} value={snap.commitSha}>
                    {snap.repository} ({snap.shortSha})
                  </option>
                ))}
              </select>
            </label>
          )}

          <label className="dependency-filter-field">
            <span className="preview-label">Target Snapshot</span>
            <select
              aria-label="Select security target snapshot"
              value={target.commitSha}
              onChange={(e) => setSelectedTargetSha(e.target.value)}
            >
              {nonBaselineSnapshots.map((snap) => (
                <option key={snap.commitSha} value={snap.commitSha}>
                  {snap.repository} ({snap.shortSha})
                </option>
              ))}
            </select>
          </label>
        </div>

        <p className="demo-note">{comparison.scoreComparisonNote}</p>

        <div className="security-kpi-grid" style={{ marginTop: '0.875rem' }}>
          <div className="dependency-stat-chip">
            <span className="preview-label">Baseline Risk ({baseline.shortSha})</span>
            <strong className="dependency-stat-value">
              {comparison.baselineRiskScore !== null ? `${comparison.baselineRiskScore} / 100` : 'Unavailable'}
            </strong>
            <span className="dependency-declared-note">
              Vuln rate: {comparison.baselineVulnerablePercent !== null ? `${comparison.baselineVulnerablePercent}%` : 'N/A'} · Cov: {comparison.baselineDependencyCoverage}% dep / {comparison.baselineSourceCoverage}% src
            </span>
          </div>

          <div className="dependency-stat-chip">
            <span className="preview-label">Target Risk ({target.shortSha})</span>
            <strong className="dependency-stat-value">
              {comparison.targetRiskScore !== null ? `${comparison.targetRiskScore} / 100` : 'Unavailable'}
            </strong>
            <span className="dependency-declared-note">
              Vuln rate: {comparison.targetVulnerablePercent !== null ? `${comparison.targetVulnerablePercent}%` : 'N/A'} · Cov: {comparison.targetDependencyCoverage}% dep / {comparison.targetSourceCoverage}% src
            </span>
          </div>

          <div className="dependency-stat-chip">
            <span className="preview-label">Risk Score Change</span>
            <strong className="dependency-stat-value">
              {formatScoreDelta(comparison.riskScoreDelta)}
            </strong>
            <span className="dependency-declared-note">
              Vuln rate delta: {formatPercentPointDelta(comparison.vulnerablePercentDelta)}
            </span>
          </div>
        </div>

        <div className="vuln-severity-grid" aria-label="Severity delta counts">
          {SEVERITIES.map((sev) => {
            const baseVal = comparison.baselineSeverityCounts[sev] ?? 0
            const targetVal = comparison.targetSeverityCounts[sev] ?? 0
            const delta = comparison.severityDeltas[sev] ?? 0
            const deltaStr = delta > 0 ? `+${delta}` : String(delta)
            return (
              <div key={sev} className="dependency-stat-chip">
                <span className="preview-label">{formatSeverityLabel(sev)}</span>
                <strong className="dependency-stat-value">
                  {baseVal} → {targetVal}
                </strong>
                <span className="dependency-declared-note">Delta: {deltaStr}</span>
              </div>
            )
          })}
        </div>
      </section>

      {comparison.trend.length >= 3 && (
        <section className="card" aria-label="Security risk trend">
          <div className="draft-header">
            <div>
              <h2>Risk Trend ({comparison.trend.length} snapshots)</h2>
              <p className="subtitle">
                Dependency Risk Score progression across compatible snapshots.
              </p>
            </div>
          </div>

          <div className="trend-chart-container">
            <svg
              viewBox="0 0 420 120"
              className="trend-svg"
              role="img"
              aria-label="Dependency risk score trend chart"
            >
              <line x1="24" y1="100" x2="396" y2="100" stroke="#e5e7eb" strokeWidth="1" />
              <line x1="24" y1="50" x2="396" y2="50" stroke="#f3f4f6" strokeWidth="1" />
              <polyline
                fill="none"
                stroke="#5b21b6"
                strokeWidth="2.5"
                points={comparison.trend
                  .map((pt, idx) => {
                    const x = 36 + (idx * (348 / Math.max(comparison.trend.length - 1, 1)))
                    const y = 96 - ((pt.dependencyRiskScore ?? 0) * 0.8)
                    return `${x},${y}`
                  })
                  .join(' ')}
              />
              {comparison.trend.map((pt, idx) => {
                const x = 36 + (idx * (348 / Math.max(comparison.trend.length - 1, 1)))
                const y = 96 - ((pt.dependencyRiskScore ?? 0) * 0.8)
                return (
                  <g key={pt.commitSha}>
                    <circle cx={x} cy={y} r="4.5" fill="#5b21b6" />
                    <text x={x} y={Math.max(12, y - 9)} textAnchor="middle" fontSize="10" fill="#1f2937">
                      {pt.dependencyRiskScore}
                    </text>
                    <text x={x} y="114" textAnchor="middle" fontSize="9.5" fill="#4b5563">
                      {pt.shortSha}
                    </text>
                  </g>
                )
              })}
            </svg>
          </div>
        </section>
      )}

      <section className="card" aria-label="Security findings diff">
        <div className="draft-header">
          <h2>Findings Comparison ({filteredFindings.length})</h2>
          <label className="dependency-filter-field">
            <span className="preview-label">Status Filter</span>
            <select
              aria-label="Filter comparison findings by status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            >
              {filterOptions.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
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
                  <th scope="col">Status</th>
                  <th scope="col">Severity</th>
                  <th scope="col">Finding</th>
                  <th scope="col">Versions</th>
                  <th scope="col">Affected Files</th>
                  <th scope="col">Action</th>
                </tr>
              </thead>
              <tbody>
                {filteredFindings.map((finding, idx) => {
                  const rowKey = `${finding.status}:${finding.id}:${finding.packageName ?? ''}:${idx}`
                  const files = Array.from(new Set([...finding.baselineFiles, ...finding.targetFiles]))
                  const ticketReq = buildTicketRequest(finding)
                  return (
                    <tr key={rowKey}>
                      <td>
                        <div className="dependency-version-cell">
                          <span className={`badge ${statusBadgeClass(finding.status)}`}>
                            {statusBadgeLabel(finding.status)}
                          </span>
                          {finding.attribution === 'ADVISORY_DB_UPDATE' && (
                            <span className="dependency-declared-note">Advisory DB update</span>
                          )}
                          {finding.attribution === 'SCAN_COVERAGE' && (
                            <span className="dependency-declared-note">Incomplete scan</span>
                          )}
                        </div>
                      </td>
                      <td>
                        <span className={`badge ${severityBadgeClass(finding.severity)}`}>
                          {formatSeverityLabel(finding.severity)}
                        </span>
                      </td>
                      <td>
                        <div className="dependency-version-cell">
                          <strong>{finding.title}</strong>
                          <code>{finding.id}</code>
                          {finding.advisoryReferences.length > 0 && (
                            <a
                              href={finding.advisoryReferences[0]}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="dependency-declared-note"
                            >
                              Advisory reference
                            </a>
                          )}
                        </div>
                      </td>
                      <td>
                        {finding.packageName ? (
                          <div className="dependency-version-cell">
                            <code>{finding.packageName}</code>
                            <span className="dependency-declared-note">
                              {finding.previousVersion ?? '—'} → {finding.currentVersion ?? '—'}
                            </span>
                          </div>
                        ) : (
                          <span className="dependency-declared-note">
                            {finding.baselineLine ? `L${finding.baselineLine}` : '—'} →{' '}
                            {finding.targetLine ? `L${finding.targetLine}` : '—'}
                          </span>
                        )}
                      </td>
                      <td>
                        <ul className="dependency-source-list">
                          {files.map((filePath) => (
                            <li key={filePath}>
                              <code>{filePath}</code>
                            </li>
                          ))}
                        </ul>
                      </td>
                      <td>
                        {onGenerateTicket && (
                          <button
                            type="button"
                            className="button-primary button-compact"
                            disabled={ticketLoadingKey !== null}
                            onClick={() => void triggerTicket(rowKey, ticketReq)}
                          >
                            {ticketLoadingKey === rowKey ? 'Generating…' : 'Generate Fix Ticket'}
                          </button>
                        )}
                        {ticketErrorKey === rowKey && ticketError && (
                          <p className="auth-error" role="alert">
                            {ticketError}
                          </p>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="empty-questions">No findings match the selected status filter.</p>
        )}
      </section>
    </div>
  )
}
