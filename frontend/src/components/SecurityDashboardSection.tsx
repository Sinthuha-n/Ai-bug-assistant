import { useMemo, useState } from 'react'
import type { FileSecurityReportResult, SecurityDashboardResult } from '../types'
import type { ExplainHandler, GenerateTicketHandler } from '../useFindingExplanation'
import { AffectedFilesTab } from './AffectedFilesTab'

interface SecurityDashboardSectionProps {
  dashboard: SecurityDashboardResult
  fileReport?: FileSecurityReportResult | null
  repository?: string
  label: string
  onExplainFinding?: ExplainHandler
  onGenerateTicket?: GenerateTicketHandler
}

const SEVERITIES = ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW', 'UNKNOWN'] as const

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

function severityBarClass(severity: string): string {
  switch (severity) {
    case 'CRITICAL':
      return 'sev-bar-critical'
    case 'HIGH':
      return 'sev-bar-high'
    case 'MEDIUM':
      return 'sev-bar-medium'
    case 'LOW':
      return 'sev-bar-low'
    default:
      return 'sev-bar-unknown'
  }
}

function riskLevelBadgeClass(riskLevel: string): string {
  switch (riskLevel) {
    case 'Critical':
      return 'badge-sev-critical'
    case 'High':
      return 'badge-sev-high'
    case 'Moderate':
      return 'badge-sev-medium'
    case 'Low':
      return 'badge-sev-low'
    default:
      return 'badge-muted'
  }
}

export function SecurityDashboardSection({
  dashboard,
  fileReport,
  repository,
  label,
  onExplainFinding,
  onGenerateTicket,
}: SecurityDashboardSectionProps) {
  const [activeTab, setActiveTab] = useState<'overview' | 'affected-files'>('overview')
  const [selectedSeverity, setSelectedSeverity] = useState<string>('ALL')
  const [expandedPriorityKeys, setExpandedPriorityKeys] = useState<Record<string, boolean>>({})

  const maxSeverityCount = useMemo(() => {
    let max = 0
    for (const sev of SEVERITIES) {
      const count = dashboard.combinedSeverityCounts[sev] ?? 0
      if (count > max) {
        max = count
      }
    }
    return Math.max(max, 1)
  }, [dashboard.combinedSeverityCounts])

  const filteredPriority = useMemo(() => {
    if (selectedSeverity === 'ALL') {
      return dashboard.priorityFindings
    }
    return dashboard.priorityFindings.filter((f) => f.severity === selectedSeverity)
  }, [dashboard.priorityFindings, selectedSeverity])

  function toggleSeverity(sev: string) {
    setSelectedSeverity((prev) => (prev === sev ? 'ALL' : sev))
  }

  function togglePriorityExpand(key: string) {
    setExpandedPriorityKeys((prev) => ({ ...prev, [key]: !prev[key] }))
  }

  return (
    <section className="card security-dashboard-card" aria-label="Security dashboard">
      <div className="draft-header">
        <div>
          <h2>Security Dashboard</h2>
          <p className="subtitle">{dashboard.summary}</p>
        </div>
        <div className="stack-pills">
          <span className="badge">{label}</span>
          <span className={`badge ${riskLevelBadgeClass(dashboard.riskLevel)}`}>
            {dashboard.riskLevel === 'UNAVAILABLE'
              ? 'Risk unavailable'
              : `${dashboard.riskLevel} risk`}
          </span>
          {dashboard.provisional && (
            <span className="badge badge-partial">Provisional</span>
          )}
        </div>
      </div>

      <div className="dashboard-tabs" role="tablist" aria-label="Security dashboard views">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'overview'}
          className={`dashboard-tab ${activeTab === 'overview' ? 'dashboard-tab-active' : ''}`}
          onClick={() => setActiveTab('overview')}
        >
          Overview
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'affected-files'}
          className={`dashboard-tab ${activeTab === 'affected-files' ? 'dashboard-tab-active' : ''}`}
          onClick={() => setActiveTab('affected-files')}
        >
          Affected Files ({fileReport?.totalAffectedFiles ?? 0})
        </button>
      </div>

      {activeTab === 'affected-files' ? (
        fileReport ? (
          <AffectedFilesTab
            report={fileReport}
            repository={repository}
            onExplainFinding={onExplainFinding}
            onGenerateTicket={onGenerateTicket}
          />
        ) : (
          <p className="empty-questions">No file-level security report available for this snapshot.</p>
        )
      ) : (
        <>

      <div className="security-kpi-grid">
        <div className="security-score-card">
          <span className="preview-label">Dependency Risk Score</span>
          <p className="score-value">
            {dashboard.dependencyRiskScore !== null ? (
              <>
                {dashboard.dependencyRiskScore}
                <span className="score-max"> / 100</span>
              </>
            ) : (
              <span className="score-max">Unavailable</span>
            )}
          </p>
          <span className="dependency-declared-note">
            Rubric {dashboard.scoringVersion}
          </span>
        </div>

        <div className="dependency-stat-chip">
          <span className="preview-label">Vulnerable Dependencies</span>
          <strong className="dependency-stat-value">
            {dashboard.vulnerableDependencyPercent !== null
              ? `${dashboard.vulnerableDependencyPercent}%`
              : 'Unavailable'}
          </strong>
          <span className="dependency-declared-note">
            Affected / scanned packages
          </span>
        </div>

        <div className="dependency-stat-chip">
          <span className="preview-label">Dependency Coverage</span>
          <strong className="dependency-stat-value">
            {dashboard.dependencyScanCoveragePercent}%
          </strong>
          <span className="dependency-declared-note">
            Status: {dashboard.dependencyScanStatus}
          </span>
        </div>

        <div className="dependency-stat-chip">
          <span className="preview-label">Source Scan Coverage</span>
          <strong className="dependency-stat-value">
            {dashboard.sourceScanCoveragePercent}%
          </strong>
          <span className="dependency-declared-note">
            Status: {dashboard.sourceScanStatus}
          </span>
        </div>
      </div>

      <div className="vuln-meta-row">
        <span>
          Commit: <code>{dashboard.commitSha.slice(0, 7)}</code> · Scanned:{' '}
          <code>{dashboard.scannedAt}</code>
        </span>
        <span>
          Confirmed advisories and heuristic source findings are tracked separately.
        </span>
      </div>

      <div className="security-dashboard-split">
        <div className="evidence-group" aria-label="Severity distribution chart">
          <div className="evidence-header">
            <strong>Severity Distribution</strong>
            {selectedSeverity !== 'ALL' ? (
              <button
                type="button"
                className="button-secondary button-compact"
                onClick={() => setSelectedSeverity('ALL')}
              >
                Clear filter ({formatSeverityLabel(selectedSeverity)})
              </button>
            ) : (
              <span className="evidence-count">Click a severity to filter</span>
            )}
          </div>

          <div className="severity-chart-list">
            {SEVERITIES.map((sev) => {
              const depCount = dashboard.dependencySeverityCounts[sev] ?? 0
              const srcCount = dashboard.sourceSeverityCounts[sev] ?? 0
              const total = dashboard.combinedSeverityCounts[sev] ?? 0
              const isSelected = selectedSeverity === sev
              const widthPercent = total > 0 ? Math.max(6, Math.round((total / maxSeverityCount) * 100)) : 0

              return (
                <button
                  key={sev}
                  type="button"
                  className={`severity-chart-row ${isSelected ? 'severity-chart-row-selected' : ''}`}
                  aria-pressed={isSelected}
                  onClick={() => toggleSeverity(sev)}
                >
                  <div className="severity-chart-labels">
                    <span className={`badge ${severityBadgeClass(sev)}`}>
                      {formatSeverityLabel(sev)}
                    </span>
                    <span className="severity-chart-counts">
                      <strong>{total}</strong> ({depCount} advisory · {srcCount} source)
                    </span>
                  </div>
                  <div className="bar-track" aria-hidden="true">
                    <div
                      className={`bar-fill ${severityBarClass(sev)}`}
                      style={{ width: `${widthPercent}%` }}
                    />
                  </div>
                </button>
              )
            })}
          </div>
        </div>

        <div className="evidence-group" aria-label="Priority findings">
          <div className="evidence-header">
            <strong>Priority Findings</strong>
            <span className="evidence-count">{filteredPriority.length} shown</span>
          </div>

          {filteredPriority.length > 0 ? (
            <ul className="priority-findings-list">
              {filteredPriority.map((finding, index) => {
                const key = `${finding.sourceType}:${finding.id}:${index}`
                const isExpanded = Boolean(expandedPriorityKeys[key])
                return (
                  <li key={key} className="priority-finding-item">
                    <div className="priority-finding-header">
                      <div className="stack-pills">
                        <span className={`badge ${severityBadgeClass(finding.severity)}`}>
                          {formatSeverityLabel(finding.severity)}
                        </span>
                        <span
                          className={`badge ${
                            finding.sourceType === 'ADVISORY' ? '' : 'badge-partial'
                          }`}
                        >
                          {finding.sourceType === 'ADVISORY'
                            ? 'Confirmed advisory'
                            : `Heuristic (${finding.confidence})`}
                        </span>
                        <code>{finding.id}</code>
                      </div>
                      <button
                        type="button"
                        className="button-secondary button-compact"
                        aria-expanded={isExpanded}
                        onClick={() => togglePriorityExpand(key)}
                      >
                        {isExpanded ? 'Hide evidence' : 'Inspect evidence'}
                      </button>
                    </div>

                    <p className="priority-finding-title">{finding.title}</p>
                    <p className="dependency-declared-note">
                      Target: <code>{finding.target}</code>
                    </p>

                    {isExpanded && (
                      <div className="priority-finding-evidence">
                        <div>
                          <strong>Evidence:</strong> <code>{finding.evidenceSummary}</code>
                        </div>
                        {finding.evidencePaths.length > 0 && (
                          <div>
                            <strong>Supporting files:</strong>{' '}
                            {finding.evidencePaths.map((path, idx) => (
                              <span key={path}>
                                {idx > 0 ? ', ' : ''}
                                <code>{path}</code>
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </li>
                )
              })}
            </ul>
          ) : (
            <p className="empty-questions">
              {selectedSeverity === 'ALL'
                ? 'No priority security findings detected.'
                : `No ${formatSeverityLabel(selectedSeverity).toLowerCase()} priority findings.`}
            </p>
          )}
        </div>
      </div>
        </>
      )}
    </section>
  )
}
