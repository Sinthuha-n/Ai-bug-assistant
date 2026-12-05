import { useMemo, useState, type FormEvent } from 'react'
import type { ToolkitRoute } from '../router'
import {
  SAMPLE_FILE_SECURITY_REPORT,
  SAMPLE_SECURITY_DASHBOARD,
  SAMPLE_SECURITY_SCAN,
  SAMPLE_VULNERABILITIES,
} from '../sampleAnalysis'
import type {
  ExplainSecurityFindingRequest,
  RepositoryInspectResponse,
} from '../types'
import {
  useFindingExplanation,
  useSecurityTicketAction,
  type ExplainHandler,
  type GenerateTicketHandler,
} from '../useFindingExplanation'
import { AffectedFilesTab } from './AffectedFilesTab'
import { isValidGitHubRepoUrl } from './HomePage'
import { SecurityExplanationPanel } from './SecurityExplanationPanel'
import { SourceSecuritySection } from './SourceSecuritySection'
import { AnalysisSkeleton, AnimatedNumber, CircularScoreRing } from './VisualPrimitives'
import { VulnerabilitiesSection } from './VulnerabilitiesSection'

export type SecuritySubTab = 'overview' | 'vulnerabilities' | 'affected-files' | 'remediation'

interface SecurityPageProps {
  inspectedRepo: RepositoryInspectResponse | null
  isLoading: boolean
  isDemoMode: boolean
  repoUrl: string
  inspectError: string | null
  onRepoUrlChange: (value: string) => void
  onAnalyzeRepo: () => void
  onShowSample: () => void
  onExplainFinding?: ExplainHandler
  onGenerateTicket?: GenerateTicketHandler
  onNavigate: (route: ToolkitRoute) => void
}

const SEVERITIES = ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW', 'UNKNOWN'] as const

function riskTone(riskLevel: string): 'critical' | 'high' | 'medium' | 'low' | 'mint' {
  switch (riskLevel) {
    case 'CRITICAL':
      return 'critical'
    case 'HIGH':
      return 'high'
    case 'MEDIUM':
      return 'medium'
    case 'LOW':
      return 'low'
    default:
      return 'mint'
  }
}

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

function sumCounts(counts: Record<string, number> | undefined): number {
  if (!counts) {
    return 0
  }
  return Object.values(counts).reduce((sum, n) => sum + n, 0)
}

export function SecurityPage({
  inspectedRepo,
  isLoading,
  isDemoMode,
  repoUrl,
  inspectError,
  onRepoUrlChange,
  onAnalyzeRepo,
  onShowSample,
  onExplainFinding,
  onGenerateTicket,
  onNavigate,
}: SecurityPageProps) {
  const [activeTab, setActiveTab] = useState<SecuritySubTab>('overview')
  const [selectedSeverityFilter, setSelectedSeverityFilter] = useState<string | null>(null)
  const { entries: explanations, requestExplanation, retryExplanation } =
    useFindingExplanation(onExplainFinding)
  const {
    loadingKey: loadingTicketKey,
    errorKey: ticketErrorKey,
    errorMessage: ticketErrorMessage,
    triggerTicket,
  } = useSecurityTicketAction(onGenerateTicket)

  const isSample = inspectedRepo === null
  const label = isSample ? 'Sample analysis' : inspectedRepo.repository
  const commitSha = isSample ? 'sample' : inspectedRepo.commitSha
  const shortSha = isSample ? 'sample' : inspectedRepo.shortSha
  const branch = isSample ? 'main' : inspectedRepo.defaultBranch
  const repository = isSample ? 'Sinthuha-n/ai-bug-assistant' : inspectedRepo.repository

  const dashboard = inspectedRepo?.securityDashboard ?? SAMPLE_SECURITY_DASHBOARD
  const vulnerabilities = inspectedRepo?.vulnerabilities ?? SAMPLE_VULNERABILITIES
  const securityScan = inspectedRepo?.securityScan ?? SAMPLE_SECURITY_SCAN
  const fileReport = inspectedRepo?.fileSecurityReport ?? SAMPLE_FILE_SECURITY_REPORT

  const confirmedAdvisoryFindings = useMemo(
    () => sumCounts(dashboard.dependencySeverityCounts),
    [dashboard.dependencySeverityCounts],
  )
  const heuristicSourceFindings = useMemo(
    () => sumCounts(dashboard.sourceSeverityCounts),
    [dashboard.sourceSeverityCounts],
  )

  const severityCounts = useMemo(() => {
    return SEVERITIES.map((sev) => ({
      severity: sev,
      label: formatSeverityLabel(sev),
      count: dashboard.combinedSeverityCounts?.[sev] ?? 0,
    }))
  }, [dashboard.combinedSeverityCounts])

  const maxSeverityCount = useMemo(
    () => Math.max(1, ...severityCounts.map((s) => s.count)),
    [severityCounts],
  )

  const remediationItems = useMemo(() => {
    const items: Array<{
      id: string
      type: 'DEPENDENCY' | 'SOURCE_CODE'
      title: string
      severity: string
      confidence: string
      location: string
      action: string
      request: ExplainSecurityFindingRequest
    }> = []

    for (const f of vulnerabilities.findings) {
      const primaryPkg = f.affectedPackages[0]
      const pkgName = primaryPkg?.name ?? 'package'
      const affectedVersion = primaryPkg?.version || 'unknown'
      const firstLocation = primaryPkg?.sourceFiles[0] ?? 'Dependency manifest'
      const fixed =
        f.fixedVersions.length > 0
          ? `Upgrade to ${f.fixedVersions.join(' or ')}`
          : 'Review advisory for mitigation'
      items.push({
        id: `dep:${f.advisoryId}:${pkgName}`,
        type: 'DEPENDENCY',
        title: `${pkgName}@${affectedVersion} (${f.advisoryId})`,
        severity: f.severity,
        confidence: 'CONFIRMED',
        location: firstLocation,
        action: fixed,
        request: {
          repository,
          commitSha,
          findingId: f.advisoryId,
          findingType: 'DEPENDENCY',
          packageName: pkgName,
          filePath: primaryPkg?.sourceFiles[0] ?? null,
        },
      })
    }

    for (const f of securityScan.findings) {
      items.push({
        id: `code:${f.ruleId}:${f.filePath}:${f.startLine}`,
        type: 'SOURCE_CODE',
        title: `${f.category} (${f.ruleId})`,
        severity: f.severity,
        confidence: f.confidence,
        location: `${f.filePath}:${f.startLine}`,
        action: f.remediation,
        request: {
          repository,
          commitSha,
          findingId: f.ruleId,
          findingType: 'SOURCE_CODE',
          filePath: f.filePath,
          startLine: f.startLine,
        },
      })
    }

    const order: Record<string, number> = { CRITICAL: 0, HIGH: 1, MEDIUM: 2, LOW: 3, UNKNOWN: 4 }
    return items.sort((a, b) => (order[a.severity] ?? 9) - (order[b.severity] ?? 9))
  }, [commitSha, repository, securityScan.findings, vulnerabilities.findings])

  const canAnalyze = !isDemoMode && isValidGitHubRepoUrl(repoUrl) && !isLoading

  function handleQuickAnalyze(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (canAnalyze) {
      onAnalyzeRepo()
    }
  }

  if (isLoading) {
    return (
      <div className="layout">
        <AnalysisSkeleton title="Running Security Analysis…" repoUrl={repoUrl} />
      </div>
    )
  }

  return (
    <div className="layout page-enter">
      <section className="card snapshot-banner-card">
        <div className="draft-header">
          <div>
            <p className="hero-eyebrow">Security Workspace</p>
            <h1>Security Analysis</h1>
            <p className="subtitle">
              Snapshot: <code className="mono">{repository}</code> · branch{' '}
              <code className="mono">{branch}</code> · commit{' '}
              <code className="mono">{shortSha}</code>
            </p>
          </div>
          <div className="actions-row">
            <span className={`badge ${isSample ? 'badge-violet' : 'badge-mint'}`}>
              {isSample ? 'Sample snapshot' : 'Shared analyzer snapshot'}
            </span>
            <button
              type="button"
              className="button-secondary button-sm"
              onClick={() => onNavigate('/analyzer')}
            >
              Complexity Analyzer
            </button>
            <button
              type="button"
              className="button-secondary button-sm"
              onClick={() => onNavigate('/reports')}
            >
              Export Report
            </button>
            {!isSample && (
              <button
                type="button"
                className="button-secondary button-sm"
                onClick={onShowSample}
              >
                Use Sample
              </button>
            )}
          </div>
        </div>

        {!isDemoMode && (
          <form onSubmit={handleQuickAnalyze} className="inline-repo-form">
            <input
              type="url"
              className="input mono"
              value={repoUrl}
              onChange={(e) => onRepoUrlChange(e.target.value)}
              placeholder="https://github.com/owner/repository"
              aria-label="Repository URL for security scan"
            />
            <button type="submit" className="button-primary" disabled={!canAnalyze}>
              Scan repository
            </button>
          </form>
        )}
        {inspectError && (
          <div className="error-banner" role="alert">
            {inspectError}
          </div>
        )}

        <nav className="sub-tabs" aria-label="Security analysis sections">
          {(
            [
              { id: 'overview', label: 'Overview' },
              {
                id: 'vulnerabilities',
                label: `Vulnerabilities (${vulnerabilities.findings.length})`,
              },
              {
                id: 'affected-files',
                label: `Affected Files (${fileReport.files.length})`,
              },
              {
                id: 'remediation',
                label: `Remediation (${remediationItems.length})`,
              },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              className={`sub-tab ${activeTab === tab.id ? 'sub-tab-active' : ''}`}
              aria-current={activeTab === tab.id ? 'page' : undefined}
              onClick={() => setActiveTab(tab.id)}
            >
              {tab.label}
            </button>
          ))}
        </nav>
      </section>

      {activeTab === 'overview' && (
        <div className="layout">
          <section className="card" aria-label="Security overview metrics">
            <div className="security-overview-hero">
              <div className="ring-panel">
                <CircularScoreRing
                  score={dashboard.dependencyRiskScore}
                  tone={riskTone(dashboard.riskLevel)}
                  label="Risk"
                  sublabel={dashboard.riskLevel}
                  size={128}
                />
                <div className="ring-meta">
                  <h2>Dependency Risk Score</h2>
                  <p className="subtitle">{dashboard.summary}</p>
                  <p className="hint mono">
                    Scoring {dashboard.scoringVersion} · Risk level: {dashboard.riskLevel}
                  </p>
                </div>
              </div>

              <div className="kpi-grid">
                <div className="kpi-card kpi-lavender">
                  <span className="kpi-label">Vulnerable Dependencies</span>
                  <strong className="kpi-value">
                    {dashboard.vulnerableDependencyPercent === null ? (
                      <span className="mono">N/A</span>
                    ) : (
                      <AnimatedNumber value={dashboard.vulnerableDependencyPercent} decimals={1} suffix="%" />
                    )}
                  </strong>
                  <span className="kpi-sub">
                    {vulnerabilities.vulnerablePackagesCount} / {vulnerabilities.scannedPackagesCount} scanned
                  </span>
                </div>

                <div className="kpi-card kpi-mint">
                  <span className="kpi-label">Dependency Scan Coverage</span>
                  <strong className="kpi-value">
                    <AnimatedNumber value={dashboard.dependencyScanCoveragePercent} decimals={1} suffix="%" />
                  </strong>
                  <span className="kpi-sub">Confirmed OSV advisory matches</span>
                </div>

                <div className="kpi-card kpi-blue">
                  <span className="kpi-label">Source Scan Coverage</span>
                  <strong className="kpi-value">
                    <AnimatedNumber value={dashboard.sourceScanCoveragePercent} decimals={1} suffix="%" />
                  </strong>
                  <span className="kpi-sub">
                    {confirmedAdvisoryFindings} advisory · {heuristicSourceFindings} heuristic
                  </span>
                </div>
              </div>
            </div>
          </section>

          <section className="card" aria-label="Severity distribution chart">
            <div className="draft-header">
              <div>
                <h2>Severity Distribution</h2>
                <p className="subtitle">
                  Confirmed advisory matches and heuristic static findings grouped by severity. Click a bar to inspect priority findings.
                </p>
              </div>
              {selectedSeverityFilter && (
                <button
                  type="button"
                  className="button-secondary button-sm"
                  onClick={() => setSelectedSeverityFilter(null)}
                >
                  Clear filter ({formatSeverityLabel(selectedSeverityFilter)})
                </button>
              )}
            </div>

            <div className="chart-bars">
              {severityCounts.map((item) => {
                const widthPercent =
                  item.count === 0 ? 0 : Math.max(8, Math.round((item.count / maxSeverityCount) * 100))
                const isSelected = selectedSeverityFilter === item.severity
                return (
                  <button
                    key={item.severity}
                    type="button"
                    className={`chart-bar-row ${isSelected ? 'chart-bar-row-selected' : ''}`}
                    onClick={() =>
                      setSelectedSeverityFilter((prev) =>
                        prev === item.severity ? null : item.severity,
                      )
                    }
                  >
                    <span className={`badge ${severityBadgeClass(item.severity)}`}>
                      {item.label}
                    </span>
                    <div className="chart-track">
                      <div
                        className={`chart-fill chart-fill-${item.severity.toLowerCase()}`}
                        style={{ width: `${widthPercent}%` }}
                      />
                    </div>
                    <strong className="mono chart-count">{item.count}</strong>
                  </button>
                )
              })}
            </div>
          </section>

          <section className="card" aria-label="Priority findings summary">
            <div className="draft-header">
              <div>
                <h2>Priority Findings</h2>
                <p className="subtitle">
                  Top findings prioritized by severity and confidence.
                </p>
              </div>
              <button
                type="button"
                className="button-secondary button-sm"
                onClick={() => setActiveTab('remediation')}
              >
                Open Remediation Checklist
              </button>
            </div>

            {dashboard.priorityFindings.length === 0 ? (
              <p className="hint">No high-priority security findings were reported for this snapshot.</p>
            ) : (
              <div className="priority-list">
                {dashboard.priorityFindings
                  .filter((pf) => !selectedSeverityFilter || pf.severity === selectedSeverityFilter)
                  .map((finding) => (
                    <div
                      key={`${finding.sourceType}:${finding.id}:${finding.target}`}
                      className="priority-item"
                    >
                      <div className="priority-item-head">
                        <span className={`badge ${severityBadgeClass(finding.severity)}`}>
                          {formatSeverityLabel(finding.severity)}
                        </span>
                        <span className="badge badge-muted">
                          {finding.sourceType === 'DEPENDENCY_ADVISORY'
                            ? 'Confirmed advisory'
                            : `Heuristic · ${finding.confidence}`}
                        </span>
                        <strong>{finding.title}</strong>
                      </div>
                      <p className="hint mono">{finding.target}</p>
                      <p className="priority-summary">{finding.evidenceSummary}</p>
                    </div>
                  ))}
              </div>
            )}
          </section>
        </div>
      )}

      {activeTab === 'vulnerabilities' && (
        <VulnerabilitiesSection
          analysis={vulnerabilities}
          repository={repository}
          label={label}
          onExplainFinding={onExplainFinding}
          onGenerateTicket={onGenerateTicket}
        />
      )}

      {activeTab === 'affected-files' && (
        <AffectedFilesTab
          report={fileReport}
          repository={repository}
          onExplainFinding={onExplainFinding}
          onGenerateTicket={onGenerateTicket}
        />
      )}

      {activeTab === 'remediation' && (
        <div className="layout">
          <section className="card" aria-label="Prioritized remediation checklist">
            <div className="draft-header">
              <div>
                <h2>Prioritized Remediation Checklist</h2>
                <p className="subtitle">
                  Explain findings with AI, generate structured fix tickets, and send them directly to Bug Assistant.
                </p>
              </div>
              <button
                type="button"
                className="button-primary"
                onClick={() => onNavigate('/bug-assistant')}
              >
                Open Bug Assistant
              </button>
            </div>

            {remediationItems.length === 0 ? (
              <p className="hint">No remediation items detected for this snapshot.</p>
            ) : (
              <div className="remediation-list">
                {remediationItems.map((item, idx) => {
                  const explainKey = `${item.request.findingType}:${item.request.findingId}:${item.request.packageName ?? ''}:${item.request.filePath ?? ''}:${item.request.startLine ?? ''}`
                  const entry = explanations[explainKey]
                  const isExplaining = Boolean(entry?.loading)
                  const isTicketing = loadingTicketKey === explainKey
                  const ticketErr = ticketErrorKey === explainKey ? ticketErrorMessage : null

                  return (
                    <article key={item.id} className="remediation-item">
                      <div className="remediation-item-head">
                        <div className="remediation-title-group">
                          <span className="mono remediation-index">#{idx + 1}</span>
                          <span className={`badge ${severityBadgeClass(item.severity)}`}>
                            {formatSeverityLabel(item.severity)}
                          </span>
                          <span className="badge badge-muted">
                            {item.type === 'DEPENDENCY' ? 'Dependency' : `Code · ${item.confidence}`}
                          </span>
                          <strong>{item.title}</strong>
                        </div>
                        <div className="actions-row">
                          <button
                            type="button"
                            className="button-secondary button-sm"
                            disabled={isExplaining}
                            onClick={() => void requestExplanation(explainKey, item.request)}
                          >
                            {isExplaining ? 'Explaining…' : entry?.data ? 'Toggle AI Explanation' : 'Explain with AI'}
                          </button>
                          {onGenerateTicket && (
                            <button
                              type="button"
                              className="button-primary button-sm"
                              disabled={isTicketing}
                              onClick={() => void triggerTicket(explainKey, item.request)}
                            >
                              {isTicketing ? 'Generating…' : 'Generate Fix Ticket'}
                            </button>
                          )}
                        </div>
                      </div>
                      <p className="hint mono">{item.location}</p>
                      <p className="remediation-action">{item.action}</p>

                      {ticketErr && <div className="error-banner">{ticketErr}</div>}
                      {entry?.open && (
                        <SecurityExplanationPanel
                          loading={entry.loading}
                          error={entry.error}
                          explanation={entry.data}
                          onRetry={() => void retryExplanation(explainKey, item.request)}
                        />
                      )}
                    </article>
                  )
                })}
              </div>
            )}
          </section>

          <SourceSecuritySection
            scan={securityScan}
            label={label}
            repository={repository}
            onExplainFinding={onExplainFinding}
            onGenerateTicket={onGenerateTicket}
          />
        </div>
      )}
    </div>
  )
}
