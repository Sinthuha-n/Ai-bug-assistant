import { useMemo, useState } from 'react'
import {
  buildClientMarkdownReport,
  buildOfflineSamplePdfBlob,
  type ReportFormat,
  type ReportType,
} from '../reportExport'
import type { ToolkitRoute } from '../router'
import {
  SAMPLE_ANALYSIS,
  SAMPLE_CODE_ANALYSIS,
  SAMPLE_DEPENDENCIES,
  SAMPLE_FILE_SECURITY_REPORT,
  SAMPLE_SECURITY_DASHBOARD,
  SAMPLE_SECURITY_SCAN,
  SAMPLE_VULNERABILITIES,
} from '../sampleAnalysis'
import { SAMPLE_SECURITY_TREND_SNAPSHOTS } from '../sampleComparison'
import type { RepositoryInspectResponse, SecurityCompareResponse } from '../types'
import type { CompareSlot } from './ComparePage'

interface ReportsPageProps {
  inspectedRepo: RepositoryInspectResponse | null
  compareSlots: CompareSlot[]
  baselineId: string | null
  onExportLiveReport?: (
    snapshot: RepositoryInspectResponse,
    reportType: ReportType,
    format: ReportFormat,
  ) => Promise<void>
  onNavigate: (route: ToolkitRoute) => void
}

const REPORT_CARDS: Array<{
  type: ReportType
  title: string
  description: string
  accent: 'lavender' | 'blue' | 'mint' | 'neutral'
}> = [
  {
    type: 'COMPLETE',
    title: 'Complete Analysis Report',
    description:
      'Executive summary, project complexity, architecture metrics, dependencies, vulnerabilities, static security findings, affected files, and remediation checklist.',
    accent: 'lavender',
  },
  {
    type: 'COMPLEXITY',
    title: 'Complexity Report',
    description:
      'Complexity score, difficulty classification, category breakdown, architecture metrics, and top complex functions/classes.',
    accent: 'blue',
  },
  {
    type: 'SECURITY',
    title: 'Security Report',
    description:
      'Dependency Risk Score, severity distribution, OSV advisories, static code findings, affected file locations, and prioritized remediation.',
    accent: 'mint',
  },
  {
    type: 'COMPARISON',
    title: 'Comparison Report',
    description:
      'Baseline vs target risk deltas, coverage changes, and new, resolved, or unchanged findings across snapshots.',
    accent: 'neutral',
  },
]

function buildSampleSnapshot(): RepositoryInspectResponse {
  return {
    repository: SAMPLE_ANALYSIS.repository,
    defaultBranch: 'main',
    commitSha: 'sample',
    shortSha: 'sample',
    totalFilesReturned: 12,
    truncated: false,
    truncationNotice: null,
    files: [],
    complexity: {
      scoringVersion: 'v1.0.0',
      commitSha: 'sample',
      overallScore: SAMPLE_ANALYSIS.overallScore,
      difficultyBand: SAMPLE_ANALYSIS.difficultyBand,
      status: 'MEASURED',
      provisional: false,
      measuredWeightCoverage: 100,
      summary: 'Sample complexity analysis.',
      categories: SAMPLE_ANALYSIS.categories.map((c) => ({
        id: c.id,
        name: c.name,
        weight: 20,
        score: c.score,
        status: c.status === 'measured' ? 'MEASURED' : 'NOT_MEASURED',
        inputs: {},
        explanation: c.summary,
        evidencePaths: [],
      })),
      testObservation: { testFileCount: 2, status: 'MEASURED', note: 'Sample', evidencePaths: [] },
    },
    codeAnalysis: SAMPLE_CODE_ANALYSIS,
    dependencies: SAMPLE_DEPENDENCIES,
    vulnerabilities: SAMPLE_VULNERABILITIES,
    securityScan: SAMPLE_SECURITY_SCAN,
    securityDashboard: SAMPLE_SECURITY_DASHBOARD,
    fileSecurityReport: SAMPLE_FILE_SECURITY_REPORT,
  }
}

export function ReportsPage({
  inspectedRepo,
  compareSlots,
  baselineId,
  onExportLiveReport,
  onNavigate,
}: ReportsPageProps) {
  const sampleSnapshot = useMemo(() => buildSampleSnapshot(), [])
  const [sourceChoice, setSourceChoice] = useState<'active' | 'sample'>(() =>
    inspectedRepo ? 'active' : 'sample',
  )
  const [reportType, setReportType] = useState<ReportType>('COMPLETE')
  const [format, setFormat] = useState<ReportFormat>('PDF')
  const [isDownloading, setIsDownloading] = useState(false)
  const [statusMessage, setStatusMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const usingLiveSnapshot = sourceChoice === 'active' && inspectedRepo !== null
  const activeSnapshot = usingLiveSnapshot ? inspectedRepo : sampleSnapshot

  const successfulCompareSlots = useMemo(
    () =>
      compareSlots.filter(
        (slot): slot is CompareSlot & { data: RepositoryInspectResponse } =>
          slot.status === 'success' && slot.data !== null,
      ),
    [compareSlots],
  )

  const comparisonForReport: SecurityCompareResponse | null = useMemo(() => {
    if (!usingLiveSnapshot) {
      const baseSnap = SAMPLE_SECURITY_TREND_SNAPSHOTS[0]
      const targetSnap = SAMPLE_SECURITY_TREND_SNAPSHOTS[1]
      const baseDash = baseSnap?.securityDashboard
      const targetDash = targetSnap?.securityDashboard
      if (baseSnap && targetSnap && baseDash && targetDash) {
        return {
          sameRepository: false,
          comparisonMode: 'TWO_REPOSITORIES',
          baselineRepository: baseSnap.repository,
          baselineCommitSha: baseSnap.commitSha,
          baselineScannedAt: baseDash.scannedAt,
          targetRepository: targetSnap.repository,
          targetCommitSha: targetSnap.commitSha,
          targetScannedAt: targetDash.scannedAt,
          scoresComparable:
            baseDash.dependencyRiskScore !== null && targetDash.dependencyRiskScore !== null,
          scoreComparisonNote: 'Sample security trend comparison.',
          baselineRiskScore: baseDash.dependencyRiskScore,
          targetRiskScore: targetDash.dependencyRiskScore,
          riskScoreDelta:
            baseDash.dependencyRiskScore !== null && targetDash.dependencyRiskScore !== null
              ? targetDash.dependencyRiskScore - baseDash.dependencyRiskScore
              : null,
          baselineVulnerablePercent: baseDash.vulnerableDependencyPercent,
          targetVulnerablePercent: targetDash.vulnerableDependencyPercent,
          vulnerablePercentDelta:
            baseDash.vulnerableDependencyPercent !== null &&
            targetDash.vulnerableDependencyPercent !== null
              ? Number(
                  (targetDash.vulnerableDependencyPercent - baseDash.vulnerableDependencyPercent).toFixed(1),
                )
              : null,
          baselineDependencyCoverage: baseDash.dependencyScanCoveragePercent,
          targetDependencyCoverage: targetDash.dependencyScanCoveragePercent,
          baselineSourceCoverage: baseDash.sourceScanCoveragePercent,
          targetSourceCoverage: targetDash.sourceScanCoveragePercent,
          baselineSeverityCounts: baseDash.combinedSeverityCounts,
          targetSeverityCounts: targetDash.combinedSeverityCounts,
          severityDeltas: {} as Record<string, number>,
          findingStatusCounts: {} as Record<string, number>,
          findings: [],
          trend: [],
          limitations: [],
        }
      }
      return null
    }
    if (successfulCompareSlots.length >= 2) {
      const base =
        successfulCompareSlots.find((s) => s.id === baselineId) ?? successfulCompareSlots[0]
      const target = successfulCompareSlots.find((s) => s.id !== base.id) ?? successfulCompareSlots[1]
      const baseDash = base.data.securityDashboard
      const targetDash = target.data.securityDashboard
      if (baseDash && targetDash) {
        return {
          sameRepository: base.data.repository === target.data.repository,
          comparisonMode: base.data.repository === target.data.repository ? 'SAME_REPOSITORY' : 'TWO_REPOSITORIES',
          baselineRepository: base.data.repository,
          baselineCommitSha: base.data.commitSha,
          baselineScannedAt: baseDash.scannedAt,
          targetRepository: target.data.repository,
          targetCommitSha: target.data.commitSha,
          targetScannedAt: targetDash.scannedAt,
          scoresComparable:
            baseDash.dependencyRiskScore !== null && targetDash.dependencyRiskScore !== null,
          scoreComparisonNote: 'Client-synthesized comparison summary from loaded Compare slots.',
          baselineRiskScore: baseDash.dependencyRiskScore,
          targetRiskScore: targetDash.dependencyRiskScore,
          riskScoreDelta:
            baseDash.dependencyRiskScore !== null && targetDash.dependencyRiskScore !== null
              ? targetDash.dependencyRiskScore - baseDash.dependencyRiskScore
              : null,
          baselineVulnerablePercent: baseDash.vulnerableDependencyPercent,
          targetVulnerablePercent: targetDash.vulnerableDependencyPercent,
          vulnerablePercentDelta:
            baseDash.vulnerableDependencyPercent !== null &&
            targetDash.vulnerableDependencyPercent !== null
              ? Number(
                  (targetDash.vulnerableDependencyPercent - baseDash.vulnerableDependencyPercent).toFixed(1),
                )
              : null,
          baselineDependencyCoverage: baseDash.dependencyScanCoveragePercent,
          targetDependencyCoverage: targetDash.dependencyScanCoveragePercent,
          baselineSourceCoverage: baseDash.sourceScanCoveragePercent,
          targetSourceCoverage: targetDash.sourceScanCoveragePercent,
          baselineSeverityCounts: baseDash.combinedSeverityCounts,
          targetSeverityCounts: targetDash.combinedSeverityCounts,
          severityDeltas: {
            CRITICAL:
              (targetDash.combinedSeverityCounts.CRITICAL ?? 0) -
              (baseDash.combinedSeverityCounts.CRITICAL ?? 0),
            HIGH:
              (targetDash.combinedSeverityCounts.HIGH ?? 0) -
              (baseDash.combinedSeverityCounts.HIGH ?? 0),
            MEDIUM:
              (targetDash.combinedSeverityCounts.MEDIUM ?? 0) -
              (baseDash.combinedSeverityCounts.MEDIUM ?? 0),
            LOW:
              (targetDash.combinedSeverityCounts.LOW ?? 0) -
              (baseDash.combinedSeverityCounts.LOW ?? 0),
            UNKNOWN:
              (targetDash.combinedSeverityCounts.UNKNOWN ?? 0) -
              (baseDash.combinedSeverityCounts.UNKNOWN ?? 0),
          },
          findingStatusCounts: {},
          findings: [],
          trend: [],
          limitations: [],
        }
      }
    }
    return null
  }, [baselineId, successfulCompareSlots, usingLiveSnapshot])

  const previewMarkdown = useMemo(
    () =>
      buildClientMarkdownReport(
        activeSnapshot,
        reportType,
        !usingLiveSnapshot,
        comparisonForReport,
      ),
    [activeSnapshot, comparisonForReport, reportType, usingLiveSnapshot],
  )

  function triggerBlobDownload(blob: Blob, filename: string) {
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = filename
    document.body.appendChild(link)
    link.click()
    link.remove()
    URL.revokeObjectURL(url)
  }

  async function handleExport(selectedFormat: ReportFormat = format) {
    if (isDownloading) {
      return
    }
    setFormat(selectedFormat)
    setIsDownloading(true)
    setError(null)
    setStatusMessage(null)

    const safeRepo = activeSnapshot.repository.replace(/\//g, '-')
    const ext = selectedFormat === 'PDF' ? 'pdf' : 'md'
    const filename = `${safeRepo}-${activeSnapshot.shortSha}-${reportType.toLowerCase()}.${ext}`

    try {
      if (!usingLiveSnapshot || !onExportLiveReport) {
        const blob =
          selectedFormat === 'PDF'
            ? buildOfflineSamplePdfBlob(previewMarkdown)
            : new Blob([previewMarkdown], { type: 'text/markdown;charset=utf-8' })
        triggerBlobDownload(blob, filename)
        setStatusMessage(`Downloaded ${filename}`)
      } else {
        await onExportLiveReport(activeSnapshot, reportType, selectedFormat)
        setStatusMessage(`Downloaded ${filename}`)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not export report.')
    } finally {
      setIsDownloading(false)
    }
  }

  return (
    <div className="layout page-enter">
      <section className="card">
        <div className="draft-header">
          <div>
            <p className="hero-eyebrow">Reports &amp; Exports</p>
            <h1>Analysis Reports</h1>
            <p className="subtitle">
              Generate downloadable PDF and Markdown reports from your active repository snapshot or offline sample data.
            </p>
          </div>
          <div className="actions-row">
            <button
              type="button"
              className="button-secondary button-sm"
              onClick={() => onNavigate('/analyzer')}
            >
              Open Analyzer
            </button>
            <button
              type="button"
              className="button-secondary button-sm"
              onClick={() => onNavigate('/security')}
            >
              Open Security
            </button>
          </div>
        </div>

        <div className="reports-source-bar">
          <div className="reports-source-info">
            <span className="label">Active Snapshot Source</span>
            <p className="hint">
              Currently selected: <code className="mono">{activeSnapshot.repository}</code> (
              <code className="mono">{activeSnapshot.shortSha}</code>)
              {usingLiveSnapshot ? ' — Live repository snapshot' : ' — Offline sample snapshot'}
            </p>
          </div>
          <div className="actions-row">
            <button
              type="button"
              className={`button-secondary button-sm ${usingLiveSnapshot ? 'button-selected' : ''}`}
              disabled={!inspectedRepo}
              onClick={() => setSourceChoice('active')}
            >
              {inspectedRepo ? `Active (${inspectedRepo.repository})` : 'No live snapshot yet'}
            </button>
            <button
              type="button"
              className={`button-secondary button-sm ${!usingLiveSnapshot ? 'button-selected' : ''}`}
              onClick={() => setSourceChoice('sample')}
            >
              Sample Snapshot
            </button>
          </div>
        </div>
      </section>

      <section className="reports-grid" aria-label="Report types">
        {REPORT_CARDS.map((card) => {
          const isSelected = reportType === card.type
          const disabled = card.type === 'COMPARISON' && comparisonForReport === null
          return (
            <button
              key={card.type}
              type="button"
              className={`report-type-card report-accent-${card.accent} ${
                isSelected ? 'report-type-card-selected' : ''
              }`}
              disabled={disabled}
              onClick={() => {
                setReportType(card.type)
                setStatusMessage(null)
              }}
            >
              <div className="report-type-head">
                <strong>{card.title}</strong>
                {isSelected && <span className="badge badge-violet">Selected</span>}
                {disabled && <span className="badge badge-muted">Needs 2+ Compare slots</span>}
              </div>
              <p className="hint">{card.description}</p>
            </button>
          )
        })}
      </section>

      <section className="card" aria-label="Report preview and export">
        <div className="draft-header">
          <div>
            <h2>{REPORT_CARDS.find((c) => c.type === reportType)?.title}</h2>
            <p className="subtitle">
              Target file:{' '}
              <code className="mono">
                {activeSnapshot.repository.replace(/\//g, '-')}-{activeSnapshot.shortSha}-
                {reportType.toLowerCase()}.{format === 'PDF' ? 'pdf' : 'md'}
              </code>
            </p>
          </div>
          <div className="actions-row">
            <button
              type="button"
              className="button-primary"
              disabled={isDownloading}
              onClick={() => void handleExport('PDF')}
            >
              {isDownloading && format === 'PDF' ? 'Generating PDF…' : 'Download PDF'}
            </button>
            <button
              type="button"
              className="button-secondary"
              disabled={isDownloading}
              onClick={() => void handleExport('MARKDOWN')}
            >
              {isDownloading && format === 'MARKDOWN' ? 'Generating Markdown…' : 'Download Markdown'}
            </button>
          </div>
        </div>

        {statusMessage && (
          <div className="success-banner" role="status">
            {statusMessage}
          </div>
        )}
        {error && (
          <div className="error-banner" role="alert">
            {error}
          </div>
        )}

        <label htmlFor="reports-page-preview" className="label">
          Markdown Preview
        </label>
        <pre id="reports-page-preview" className="export-preview-box mono">
          {previewMarkdown}
        </pre>
      </section>
    </div>
  )
}
