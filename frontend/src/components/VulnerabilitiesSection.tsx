import { Fragment, useMemo, useState } from 'react'
import type { ExplainSecurityFindingRequest, VulnerabilityAnalysisResult } from '../types'
import {
  useFindingExplanation,
  useSecurityTicketAction,
  type ExplainHandler,
  type GenerateTicketHandler,
} from '../useFindingExplanation'
import { SecurityExplanationPanel } from './SecurityExplanationPanel'

interface VulnerabilitiesSectionProps {
  analysis: VulnerabilityAnalysisResult
  repository?: string
  label: string
  onExplainFinding?: ExplainHandler
  onGenerateTicket?: GenerateTicketHandler
}

const SEVERITY_ORDER = ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW', 'UNKNOWN'] as const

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
      return 'Unknown'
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

export function VulnerabilitiesSection({
  analysis,
  repository,
  label,
  onExplainFinding,
  onGenerateTicket,
}: VulnerabilitiesSectionProps) {
  const [searchQuery, setSearchQuery] = useState('')
  const [severityFilter, setSeverityFilter] = useState('ALL')
  const [ecosystemFilter, setEcosystemFilter] = useState('ALL')
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({})
  const { entries: aiEntries, requestExplanation, retryExplanation } = useFindingExplanation(onExplainFinding)
  const { loadingKey: ticketLoadingKey, errorKey: ticketErrorKey, errorMessage: ticketError, triggerTicket } =
    useSecurityTicketAction(onGenerateTicket)

  const statusLabel =
    analysis.status === 'MEASURED'
      ? 'Measured'
      : analysis.status === 'PARTIAL'
        ? 'Partial scan'
        : analysis.status === 'UNAVAILABLE'
          ? 'Unavailable'
          : 'Not measured'

  const ecosystems = useMemo(() => {
    const set = new Set<string>()
    for (const finding of analysis.findings) {
      for (const pkg of finding.affectedPackages) {
        set.add(pkg.ecosystem)
      }
    }
    return Array.from(set)
  }, [analysis.findings])

  const filteredFindings = useMemo(() => {
    const query = searchQuery.trim().toLowerCase()
    return analysis.findings.filter((finding) => {
      if (severityFilter !== 'ALL' && finding.severity !== severityFilter) {
        return false
      }
      if (
        ecosystemFilter !== 'ALL' &&
        !finding.affectedPackages.some((pkg) => pkg.ecosystem === ecosystemFilter)
      ) {
        return false
      }
      if (!query) {
        return true
      }
      const matchesAdvisory = finding.advisoryId.toLowerCase().includes(query)
      const matchesAlias = finding.aliases.some((alias) => alias.toLowerCase().includes(query))
      const matchesSummary = finding.summary.toLowerCase().includes(query)
      const matchesPkg = finding.affectedPackages.some(
        (pkg) =>
          pkg.name.toLowerCase().includes(query) ||
          pkg.version.toLowerCase().includes(query) ||
          pkg.sourceFiles.some((file) => file.toLowerCase().includes(query)),
      )
      return matchesAdvisory || matchesAlias || matchesSummary || matchesPkg
    })
  }, [analysis.findings, ecosystemFilter, searchQuery, severityFilter])

  function toggleExpanded(advisoryId: string) {
    setExpandedIds((prev) => ({ ...prev, [advisoryId]: !prev[advisoryId] }))
  }

  return (
    <section className="card" aria-label="Vulnerabilities">
      <div className="draft-header">
        <div>
          <h2>Vulnerabilities</h2>
          <p className="subtitle">{analysis.note}</p>
        </div>
        <div className="stack-pills">
          <span className="badge">{label}</span>
          <span
            className={`badge ${
              analysis.status === 'PARTIAL'
                ? 'badge-partial'
                : analysis.status === 'UNAVAILABLE'
                  ? 'badge-sev-critical'
                  : analysis.status === 'NOT_MEASURED'
                    ? 'badge-muted'
                    : ''
            }`}
          >
            {statusLabel}
          </span>
        </div>
      </div>

      <div className="vuln-severity-grid" aria-label="Severity counts">
        {SEVERITY_ORDER.map((sev) => (
          <div key={sev} className="dependency-stat-chip">
            <span className="preview-label">{formatSeverityLabel(sev)}</span>
            <strong className="dependency-stat-value">
              {analysis.severityCounts[sev] ?? 0}
            </strong>
          </div>
        ))}
      </div>

      <div className="vuln-meta-row">
        <span>
          Coverage: <strong>{analysis.scanCoveragePercent}%</strong> ({analysis.scannedPackagesCount}/
          {analysis.totalDependencies} scanned · {analysis.cleanPackagesCount} clean ·{' '}
          {analysis.notScannedCount} not scanned)
        </span>
        <span>
          Commit: <code>{analysis.commitSha.slice(0, 7)}</code> · Scanned:{' '}
          <code>{analysis.scannedAt}</code>
        </span>
      </div>

      {analysis.status === 'UNAVAILABLE' && (
        <div className="error-banner" role="alert">
          <div>
            <strong>Vulnerability scan unavailable</strong>
            <p>{analysis.note}</p>
          </div>
        </div>
      )}

      {analysis.status === 'PARTIAL' && analysis.notScannedPackages.length > 0 && (
        <div className="warning-banner" role="status">
          <strong>Not scanned ({analysis.notScannedPackages.length}):</strong>{' '}
          {analysis.notScannedPackages.slice(0, 5).map((item, idx) => (
            <span key={item}>
              {idx > 0 ? ', ' : ''}
              <code>{item}</code>
            </span>
          ))}
          {analysis.notScannedPackages.length > 5 && (
            <span> and {analysis.notScannedPackages.length - 5} more</span>
          )}
        </div>
      )}

      {analysis.findings.length > 0 ? (
        <>
          <div className="dependency-filters">
            <label className="dependency-filter-field dependency-search-field">
              <span className="preview-label">Search</span>
              <input
                type="search"
                aria-label="Search vulnerabilities"
                placeholder="Search package, advisory ID, CVE, or file..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </label>

            <label className="dependency-filter-field">
              <span className="preview-label">Severity</span>
              <select
                aria-label="Filter by severity"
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
              <span className="preview-label">Ecosystem</span>
              <select
                aria-label="Filter vulnerabilities by ecosystem"
                value={ecosystemFilter}
                onChange={(e) => setEcosystemFilter(e.target.value)}
              >
                <option value="ALL">All ecosystems</option>
                {ecosystems.map((eco) => (
                  <option key={eco} value={eco}>
                    {eco}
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
                    <th scope="col">Package</th>
                    <th scope="col">Affected Version</th>
                    <th scope="col">Severity</th>
                    <th scope="col">Advisory ID</th>
                    <th scope="col">Affected File</th>
                    <th scope="col">Details</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredFindings.map((finding) => {
                    const isExpanded = Boolean(expandedIds[finding.advisoryId])
                    const allFiles = Array.from(
                      new Set(finding.affectedPackages.flatMap((pkg) => pkg.sourceFiles)),
                    )
                    const primaryPkg = finding.affectedPackages[0]
                    const explainKey = `vuln:${finding.advisoryId}`
                    const explainState = aiEntries[explainKey]
                    const explainReq: ExplainSecurityFindingRequest = {
                      repository: repository ?? '',
                      commitSha: analysis.commitSha,
                      findingType: 'DEPENDENCY',
                      findingId: finding.advisoryId,
                      filePath: allFiles[0] ?? null,
                      packageName: primaryPkg?.name ?? null,
                    }
                    return (
                      <Fragment key={finding.advisoryId}>
                        <tr>
                          <td>
                            <ul className="dependency-source-list">
                              {finding.affectedPackages.map((pkg) => (
                                <li key={`${pkg.ecosystem}:${pkg.name}:${pkg.version}`}>
                                  <code>{pkg.name}</code>{' '}
                                  <span className="stack-pill">{pkg.ecosystem}</span>
                                </li>
                              ))}
                            </ul>
                          </td>
                          <td>
                            <ul className="dependency-source-list">
                              {finding.affectedPackages.map((pkg) => (
                                <li key={`${pkg.ecosystem}:${pkg.name}:${pkg.version}:ver`}>
                                  <code>{pkg.version}</code>
                                </li>
                              ))}
                            </ul>
                          </td>
                          <td>
                            <span className={`badge ${severityBadgeClass(finding.severity)}`}>
                              {formatSeverityLabel(finding.severity)}
                              {finding.cvssScore !== null ? ` (${finding.cvssScore})` : ''}
                            </span>
                          </td>
                          <td>
                            <div className="dependency-version-cell">
                              <code>{finding.advisoryId}</code>
                              {finding.aliases.length > 0 && (
                                <span className="dependency-declared-note">
                                  {finding.aliases.join(', ')}
                                </span>
                              )}
                            </div>
                          </td>
                          <td>
                            {allFiles.length > 0 ? (
                              <ul className="dependency-source-list">
                                {allFiles.map((filePath) => (
                                  <li key={filePath}>
                                    <code>{filePath}</code>
                                  </li>
                                ))}
                              </ul>
                            ) : (
                              <span className="dependency-declared-note">—</span>
                            )}
                          </td>
                          <td>
                            <div className="stack-pills">
                              <button
                                type="button"
                                className="button-secondary button-compact"
                                aria-expanded={isExpanded}
                                onClick={() => toggleExpanded(finding.advisoryId)}
                              >
                                {isExpanded ? 'Hide' : 'Details'}
                              </button>
                              {onExplainFinding && (
                                <button
                                  type="button"
                                  className="button-secondary button-compact"
                                  onClick={() => void requestExplanation(explainKey, explainReq)}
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
                                  onClick={() => void triggerTicket(explainKey, explainReq)}
                                >
                                  {ticketLoadingKey === explainKey ? 'Generating…' : 'Generate Fix Ticket'}
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                        {isExpanded && (
                          <tr className="vuln-detail-row">
                            <td colSpan={6}>
                              <div className="vuln-detail-panel">
                                <p className="vuln-detail-summary">
                                  <strong>{finding.summary}</strong>
                                </p>
                                <p className="vuln-detail-description">{finding.details}</p>
                                <div className="vuln-detail-meta">
                                  <div>
                                    <strong>Fixed versions:</strong>{' '}
                                    {finding.fixedVersions.length > 0 ? (
                                      finding.fixedVersions.map((ver, idx) => (
                                        <span key={ver}>
                                          {idx > 0 ? ', ' : ''}
                                          <code>{ver}</code>
                                        </span>
                                      ))
                                    ) : (
                                      <span>No fixed version listed</span>
                                    )}
                                  </div>
                                  {finding.references.length > 0 && (
                                    <div>
                                      <strong>Advisory references:</strong>
                                      <ul className="evidence-paths">
                                        {finding.references.map((url) => (
                                          <li key={url}>
                                            <a href={url} target="_blank" rel="noopener noreferrer">
                                              {url}
                                            </a>
                                          </li>
                                        ))}
                                      </ul>
                                    </div>
                                  )}
                                </div>
                              </div>
                            </td>
                          </tr>
                        )}
                        {explainState?.open && (
                          <tr className="vuln-detail-row">
                            <td colSpan={6}>
                              <SecurityExplanationPanel
                                loading={explainState.loading}
                                error={explainState.error}
                                explanation={explainState.data}
                                onRetry={() => void retryExplanation(explainKey, explainReq)}
                              />
                            </td>
                          </tr>
                        )}
                        {ticketErrorKey === explainKey && ticketError && (
                          <tr className="vuln-detail-row">
                            <td colSpan={6}>
                              <div className="error-banner" role="alert">
                                <div>
                                  <strong>Could not generate fix ticket</strong>
                                  <p>{ticketError}</p>
                                </div>
                                <button
                                  type="button"
                                  className="button-retry"
                                  onClick={() => void triggerTicket(explainKey, explainReq)}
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
              No vulnerability findings match the current search or filters.
            </p>
          )}
        </>
      ) : analysis.status !== 'UNAVAILABLE' ? (
        <p className="empty-questions">
          {analysis.scannedPackagesCount > 0
            ? `No known vulnerabilities found across ${analysis.scannedPackagesCount} scanned package(s).`
            : 'No packages with resolved versions were available to scan.'}
        </p>
      ) : null}
    </section>
  )
}
