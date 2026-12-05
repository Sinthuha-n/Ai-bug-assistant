import { useMemo, useState, type FormEvent } from 'react'
import type { ReportFormat, ReportType } from '../reportExport'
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
import type { CodeAnalysisResult, MetricStatus, RepositoryInspectResponse } from '../types'
import type { ExplainHandler, GenerateTicketHandler } from '../useFindingExplanation'
import { DependenciesSection } from './DependenciesSection'
import { ExportReportDialog } from './ExportReportDialog'
import { isValidGitHubRepoUrl } from './HomePage'
import { AnalysisSkeleton, CircularScoreRing } from './VisualPrimitives'

interface AnalyzerPageProps {
  inspectedRepo?: RepositoryInspectResponse | null
  isLoading?: boolean
  isDemoMode?: boolean
  repoUrl?: string
  inspectError?: string | null
  onRepoUrlChange?: (value: string) => void
  onAnalyzeRepo?: () => void
  onShowSample?: () => void
  onAddToCompare?: () => void
  onExplainFinding?: ExplainHandler
  onGenerateTicket?: GenerateTicketHandler
  onExportLiveReport?: (reportType: ReportType, format: ReportFormat) => Promise<void>
  onNavigate?: (route: ToolkitRoute) => void
}

function formatMetricStatus(status: MetricStatus): string {
  if (status === 'MEASURED') {
    return 'Measured'
  }
  if (status === 'PARTIAL') {
    return 'Partial'
  }
  return 'Not measured'
}

function CodeAnalysisSection({
  analysis,
  label,
}: {
  analysis: CodeAnalysisResult
  label: string
}) {
  const statusLabel =
    analysis.status === 'MEASURED'
      ? 'Measured'
      : analysis.status === 'PARTIAL'
        ? 'Partial'
        : 'Not measured'

  return (
    <section className="card" aria-label="Code analysis">
      <div className="draft-header">
        <div>
          <h2>Code Analysis</h2>
          <p className="subtitle">{analysis.note}</p>
        </div>
        <div className="stack-pills">
          <span className="badge">{label}</span>
          <span
            className={`badge ${
              analysis.status === 'PARTIAL'
                ? 'badge-partial'
                : analysis.status === 'NOT_MEASURED'
                  ? 'badge-muted'
                  : ''
            }`}
          >
            {statusLabel}
          </span>
        </div>
      </div>

      {analysis.parseFailures.length > 0 && (
        <div className="warning-banner" role="status">
          <strong>Parse failures ({analysis.parseFailures.length}):</strong>
          <ul className="evidence-paths">
            {analysis.parseFailures.map((failure) => (
              <li key={failure.filePath}>
                <code>{failure.filePath}</code> — {failure.reason}
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="code-analysis-blocks">
        <div className="evidence-group">
          <div className="evidence-header">
            <strong>Highest-Complexity Functions</strong>
            <span className="evidence-count">{analysis.topFunctions.length} shown</span>
          </div>
          {analysis.topFunctions.length > 0 ? (
            <ul className="evidence-paths">
              {analysis.topFunctions.map((fn) => (
                <li key={`${fn.filePath}:${fn.startLine}:${fn.name}`}>
                  <strong>{fn.name}</strong> ({fn.language}, complexity <strong>{fn.complexity}</strong>) —{' '}
                  <code>{fn.filePath}</code> (L{fn.startLine}–L{fn.endLine})
                </li>
              ))}
            </ul>
          ) : (
            <p className="empty-questions">No functions or methods parsed.</p>
          )}
        </div>

        <div className="evidence-group">
          <div className="evidence-header">
            <strong>Repeated Code Blocks (20+ normalized tokens)</strong>
            <span className="evidence-count">{analysis.repeatedBlocks.length} found</span>
          </div>
          {analysis.repeatedBlocks.length > 0 ? (
            <ul className="evidence-paths">
              {analysis.repeatedBlocks.map((block, index) => (
                <li key={index}>
                  {block.tokenCount} tokens:{' '}
                  <code>
                    {block.firstLocation.filePath} (L{block.firstLocation.startLine}–L{block.firstLocation.endLine})
                  </code>{' '}
                  and{' '}
                  <code>
                    {block.secondLocation.filePath} (L{block.secondLocation.startLine}–L{block.secondLocation.endLine})
                  </code>
                </li>
              ))}
            </ul>
          ) : (
            <p className="empty-questions">No repeated blocks (20+ tokens) detected.</p>
          )}
        </div>

        <div className="evidence-group">
          <div className="evidence-header">
            <strong>Detected Patterns</strong>
          </div>
          <ul className="evidence-paths">
            {analysis.patterns.map((pattern) => (
              <li key={pattern.id}>
                <strong>{pattern.name}:</strong>{' '}
                {pattern.detected ? (
                  <>
                    Detected (
                    {pattern.locations
                      .slice(0, 3)
                      .map((loc) => `${loc.filePath}:${loc.startLine}`)
                      .join(', ')}
                    )
                  </>
                ) : (
                  'Not detected'
                )}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  )
}

function formatBytes(size: number | null): string {
  if (size === null || size === undefined) {
    return '—'
  }
  if (size < 1024) {
    return `${size} B`
  }
  if (size < 1024 * 1024) {
    return `${(size / 1024).toFixed(1)} KB`
  }
  return `${(size / (1024 * 1024)).toFixed(1)} MB`
}

export function AnalyzerPage({
  inspectedRepo,
  isLoading = false,
  isDemoMode = false,
  repoUrl = '',
  inspectError = null,
  onRepoUrlChange,
  onAnalyzeRepo,
  onShowSample,
  onAddToCompare,
  onExportLiveReport,
  onNavigate,
}: AnalyzerPageProps) {
  const [selectedCategoryId, setSelectedCategoryId] = useState(
    SAMPLE_ANALYSIS.categories[0].id,
  )
  const [selectedLiveCategoryId, setSelectedLiveCategoryId] = useState('codebase_size')
  const [showExportDialog, setShowExportDialog] = useState(false)

  const sampleSnapshot: RepositoryInspectResponse = useMemo(
    () => ({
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
    }),
    [],
  )

  const canAnalyze = !isDemoMode && Boolean(onAnalyzeRepo) && isValidGitHubRepoUrl(repoUrl) && !isLoading

  function handleQuickAnalyze(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (canAnalyze && onAnalyzeRepo) {
      onAnalyzeRepo()
    }
  }

  if (isLoading) {
    return (
      <div className="layout">
        <AnalysisSkeleton title="Analyzing repository…" repoUrl={repoUrl} />
      </div>
    )
  }

  if (inspectedRepo) {
    const complexity = inspectedRepo.complexity ?? null
    const liveCategories = complexity?.categories ?? []
    const selectedLiveCategory =
      liveCategories.find((cat) => cat.id === selectedLiveCategoryId) ??
      liveCategories[0] ??
      null

    const renderLiveCategoryDetails = (category: NonNullable<typeof selectedLiveCategory>) => (
      <>
        <div className="draft-header">
          <h2>{category.name}</h2>
          <span className="badge">
            {category.status === 'MEASURED' && category.score !== null
              ? `${category.score} / 100`
              : 'Not measured'}
          </span>
        </div>

        <p className="subtitle">{category.explanation}</p>

        <div className="evidence-list">
          <div className="evidence-group">
            <div className="evidence-header">
              <strong>Measured Inputs</strong>
              <span className="evidence-count">Weight {category.weight}%</span>
            </div>
            <ul className="evidence-paths">
              {Object.entries(category.inputs).map(([key, val]) => (
                <li key={key}>
                  <code>{key}</code>: {String(val)}
                </li>
              ))}
            </ul>
          </div>

          {category.evidencePaths.length > 0 && (
            <div className="evidence-group">
              <div className="evidence-header">
                <strong>Supporting Files</strong>
              </div>
              <ul className="evidence-paths">
                {category.evidencePaths.map((filePath) => (
                  <li key={filePath}>
                    <code>{filePath}</code>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </>
    )

    return (
      <div className="layout">
        <section className="card" aria-label="Live repository snapshot">
          <div className="draft-header">
            <div>
              <h1>Estimated implementation complexity</h1>
              <p className="subtitle repo-name">
                {inspectedRepo.repository} · Branch <code>{inspectedRepo.defaultBranch}</code> · Commit{' '}
                <code title={inspectedRepo.commitSha}>{inspectedRepo.shortSha}</code>
              </p>
            </div>
            <div className="stack-pills">
              <span className="badge badge-mint">Live snapshot</span>
              {complexity?.difficultyBand && (
                <span className="badge badge-violet">{complexity.difficultyBand}</span>
              )}
              {complexity?.provisional && (
                <span className="badge badge-partial">
                  Provisional ({complexity.measuredWeightCoverage}% coverage)
                </span>
              )}
              {onNavigate && (
                <button
                  type="button"
                  className="button-primary button-sm"
                  onClick={() => onNavigate('/security')}
                >
                  Open Security Analysis
                </button>
              )}
            </div>
          </div>

          {!isDemoMode && onAnalyzeRepo && onRepoUrlChange && (
            <form onSubmit={handleQuickAnalyze} className="inline-repo-form">
              <input
                type="url"
                className="input mono"
                value={repoUrl}
                onChange={(e) => onRepoUrlChange(e.target.value)}
                placeholder="https://github.com/owner/repository"
                aria-label="Repository URL for complexity analysis"
              />
              <button type="submit" className="button-primary" disabled={!canAnalyze}>
                Analyze
              </button>
            </form>
          )}
          {inspectError && (
            <div className="error-banner" role="alert">
              {inspectError}
            </div>
          )}

          {complexity ? (
            <div className="analyzer-summary-bar">
              <div className="score-box score-box-ring">
                <CircularScoreRing
                  score={complexity.overallScore}
                  size={104}
                  tone="violet"
                  label="Score"
                  sublabel="/ 100"
                />
                <div>
                  <span className="preview-label">Overall Score</span>
                  <p className="score-value">
                    {complexity.overallScore !== null ? (
                      <>
                        {complexity.overallScore}
                        <span className="score-max"> / 100</span>
                      </>
                    ) : (
                      <span className="score-max">Not measured</span>
                    )}
                  </p>
                </div>
              </div>

              <div className="stack-box">
                <span className="preview-label">
                  Rubric {complexity.scoringVersion}
                </span>
                <p className="subtitle">{complexity.summary}</p>
                <p className="demo-note snapshot-note">
                  Files listed: <strong>{inspectedRepo.totalFilesReturned}</strong>. Estimates implementation complexity only; does not grade code quality or security.
                </p>
              </div>
            </div>
          ) : (
            <div className="snapshot-meta">
              <div className="meta-chip">
                <span className="preview-label">Default Branch</span>
                <p className="meta-value"><code>{inspectedRepo.defaultBranch}</code></p>
              </div>
              <div className="meta-chip">
                <span className="preview-label">Commit SHA</span>
                <p className="meta-value" title={inspectedRepo.commitSha}>
                  <code>{inspectedRepo.shortSha}</code>
                </p>
              </div>
              <div className="meta-chip">
                <span className="preview-label">Files Listed</span>
                <p className="meta-value">{inspectedRepo.totalFilesReturned}</p>
              </div>
              <div className="meta-chip">
                <span className="preview-label">Complexity Score</span>
                <p className="meta-value">Not measured</p>
              </div>
            </div>
          )}

          {inspectedRepo.truncated && (
            <div className="warning-banner" role="status">
              <strong>Incomplete tree:</strong>{' '}
              {inspectedRepo.truncationNotice || 'The repository file list was truncated.'}
            </div>
          )}

          <div className="snapshot-actions">
            <button
              type="button"
              className="button-secondary"
              onClick={() => setShowExportDialog(true)}
            >
              Export Report
            </button>
            {onAddToCompare && (
              <button
                type="button"
                className="button-primary"
                onClick={onAddToCompare}
              >
                Add to Compare
              </button>
            )}
            {onShowSample && (
              <button
                type="button"
                className="button-secondary"
                onClick={onShowSample}
              >
                View sample analysis
              </button>
            )}
          </div>
        </section>

        {complexity && liveCategories.length > 0 && selectedLiveCategory && (
          <div className="analyzer-split">
            <section className="card" aria-label="Complexity categories">
              <h2 className="section-heading">Complexity Categories</h2>
              <div className="category-list" role="list">
                {liveCategories.map((category) => {
                  const isSelected = category.id === selectedLiveCategory.id
                  const isMeasured = category.status === 'MEASURED' && category.score !== null
                  return (
                    <div key={category.id} className="category-wrapper">
                      <button
                        type="button"
                        className={`category-item ${isSelected ? 'category-item-selected' : ''}`}
                        aria-pressed={isSelected}
                        onClick={() => setSelectedLiveCategoryId(category.id)}
                      >
                        <div className="category-row">
                          <span className="category-name">
                            {category.name} ({category.weight}%)
                          </span>
                          <span className="category-score">
                            {isMeasured ? `${category.score} / 100` : 'Not measured'}
                          </span>
                        </div>
                        <div className="bar-track" aria-hidden="true">
                          <div
                            className={`bar-fill ${!isMeasured ? 'bar-fill-muted' : ''}`}
                            style={{ width: isMeasured ? `${category.score}%` : '0%' }}
                          />
                        </div>
                      </button>
                      {isSelected && (
                        <div className="mobile-inline-evidence" aria-hidden="true">
                          {renderLiveCategoryDetails(category)}
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            </section>

            <section className="card desktop-evidence-panel" aria-label="Category scoring details">
              {renderLiveCategoryDetails(selectedLiveCategory)}
            </section>
          </div>
        )}

        {complexity?.testObservation && (
          <section className="card" aria-label="Test observation">
            <div className="draft-header">
              <h2>Test Observation</h2>
              <span className="badge badge-muted">Separate observation</span>
            </div>
            <p className="subtitle">
              Test files:{' '}
              <strong>
                {complexity.testObservation.testFileCount !== null
                  ? complexity.testObservation.testFileCount
                  : 'Not measured'}
              </strong>{' '}
              — {complexity.testObservation.note}
            </p>
          </section>
        )}

        <section className="card" aria-label="Measured repository metrics">
          <div className="draft-header">
            <h2>Repository Metrics</h2>
            <span className="badge">Commit {inspectedRepo.shortSha}</span>
          </div>

          {inspectedRepo.metrics && inspectedRepo.metrics.length > 0 ? (
            <div className="metrics-grid">
              {inspectedRepo.metrics.map((metric) => (
                <article key={metric.id} className="metric-card">
                  <div className="metric-header">
                    <h3>{metric.label}</h3>
                    <span
                      className={`badge ${
                        metric.status === 'PARTIAL'
                          ? 'badge-partial'
                          : metric.status === 'NOT_MEASURED'
                            ? 'badge-muted'
                            : ''
                      }`}
                    >
                      {formatMetricStatus(metric.status)}
                    </span>
                  </div>

                  <p className="metric-value">
                    {metric.value === null ? 'Not measured' : `${metric.value} ${metric.unit}`}
                  </p>
                  <p className="metric-note">{metric.note}</p>

                  {metric.evidencePaths.length > 0 && (
                    <ul className="metric-paths">
                      {metric.evidencePaths.map((path) => (
                        <li key={path}>
                          <code>{path}</code>
                        </li>
                      ))}
                    </ul>
                  )}
                </article>
              ))}
            </div>
          ) : (
            <p className="empty-questions">No metrics available for this snapshot.</p>
          )}
        </section>

        {inspectedRepo.codeAnalysis && (
          <CodeAnalysisSection
            analysis={inspectedRepo.codeAnalysis}
            label={`Commit ${inspectedRepo.shortSha}`}
          />
        )}

        {inspectedRepo.dependencies && (
          <DependenciesSection
            analysis={inspectedRepo.dependencies}
            label={`Commit ${inspectedRepo.shortSha}`}
          />
        )}

        <section className="card" aria-label="Repository files">
          <h2 className="section-heading">Files ({inspectedRepo.files.length})</h2>
          {inspectedRepo.files.length > 0 ? (
            <ul className="file-list">
              {inspectedRepo.files.map((file) => (
                <li key={file.path} className="file-row">
                  <code className="file-path">{file.path}</code>
                  <span className="file-size">{formatBytes(file.size)}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="empty-questions">No non-generated files found in this snapshot.</p>
          )}
        </section>

        {showExportDialog && (
          <ExportReportDialog
            snapshot={inspectedRepo}
            isSample={false}
            comparison={null}
            onClose={() => setShowExportDialog(false)}
            onDownloadLive={onExportLiveReport}
          />
        )}
      </div>
    )
  }

  const selectedCategory =
    SAMPLE_ANALYSIS.categories.find((cat) => cat.id === selectedCategoryId) ??
    SAMPLE_ANALYSIS.categories[0]

  const renderSampleCategoryDetails = (category: typeof selectedCategory) => (
    <>
      <div className="draft-header">
        <h2>{category.name}</h2>
        <span className="badge">
          {category.status === 'not_measured'
            ? 'Not measured'
            : `${category.score} / 100`}
        </span>
      </div>

      <p className="subtitle">{category.summary}</p>

      {category.observedSignal && (
        <p className="observed-callout">{category.observedSignal}</p>
      )}

      <div className="evidence-list">
        {category.evidence.map((item) => (
          <div key={item.label} className="evidence-group">
            <div className="evidence-header">
              <strong>{item.label}</strong>
              <span className="evidence-count">{item.count}</span>
            </div>
            <ul className="evidence-paths">
              {item.paths.map((filePath) => (
                <li key={filePath}>
                  <code>{filePath}</code>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </>
  )

  return (
    <div className="layout">
      <section className="card">
        <div className="draft-header">
          <div>
            <h1>Project Complexity Analysis</h1>
            <p className="subtitle repo-name">
              {SAMPLE_ANALYSIS.repository} · Branch <code>main</code> · Commit <code>sample</code>
            </p>
          </div>
          <div className="stack-pills">
            <span className="badge badge-violet">Sample analysis</span>
            <span className="badge badge-band">{SAMPLE_ANALYSIS.difficultyBand}</span>
            {onNavigate && (
              <button
                type="button"
                className="button-primary button-compact"
                onClick={() => onNavigate('/security')}
              >
                Open Security Analysis
              </button>
            )}
            <button
              type="button"
              className="button-secondary button-compact"
              onClick={() => setShowExportDialog(true)}
            >
              Export Report
            </button>
          </div>
        </div>

        {!isDemoMode && onAnalyzeRepo && onRepoUrlChange && (
          <form onSubmit={handleQuickAnalyze} className="inline-repo-form">
            <input
              type="url"
              className="input mono"
              value={repoUrl}
              onChange={(e) => onRepoUrlChange(e.target.value)}
              placeholder="https://github.com/owner/repository"
              aria-label="Repository URL for complexity analysis"
            />
            <button type="submit" className="button-primary" disabled={!canAnalyze}>
              Analyze
            </button>
          </form>
        )}
        {inspectError && (
          <div className="error-banner" role="alert">
            {inspectError}
          </div>
        )}

        <div className="analyzer-summary-bar">
          <div className="score-box score-box-ring">
            <CircularScoreRing
              score={SAMPLE_ANALYSIS.overallScore}
              size={104}
              tone="violet"
              label="Score"
              sublabel="/ 100"
            />
            <div>
              <span className="preview-label">Overall Score</span>
              <p className="score-value">
                {SAMPLE_ANALYSIS.overallScore}
                <span className="score-max"> / 100</span>
              </p>
            </div>
          </div>

          <div className="stack-box">
            <span className="preview-label">Detected Stack</span>
            <div className="stack-pills">
              {SAMPLE_ANALYSIS.stack.map((tech) => (
                <span key={tech} className="stack-pill">
                  {tech}
                </span>
              ))}
            </div>
          </div>
        </div>
      </section>

      <div className="analyzer-split">
        <section className="card" aria-label="Complexity categories">
          <h2 className="section-heading">Categories</h2>
          <div className="category-list" role="list">
            {SAMPLE_ANALYSIS.categories.map((category) => {
              const isSelected = category.id === selectedCategory.id
              return (
                <div key={category.id} className="category-wrapper">
                  <button
                    type="button"
                    className={`category-item ${isSelected ? 'category-item-selected' : ''}`}
                    aria-pressed={isSelected}
                    onClick={() => setSelectedCategoryId(category.id)}
                  >
                    <div className="category-row">
                      <span className="category-name">{category.name}</span>
                      <span className="category-score">
                        {category.status === 'not_measured'
                          ? 'Not measured'
                          : `${category.score} / 100`}
                      </span>
                    </div>
                    <div className="bar-track" aria-hidden="true">
                      <div
                        className={`bar-fill ${
                          category.status === 'not_measured' ? 'bar-fill-muted' : ''
                        }`}
                        style={{
                          width:
                            category.status === 'not_measured' || category.score === null
                              ? '0%'
                              : `${category.score}%`,
                        }}
                      />
                    </div>
                    {category.observedSignal && (
                      <span className="signal-tag">{category.observedSignal}</span>
                    )}
                  </button>
                  {isSelected && (
                    <div className="mobile-inline-evidence" aria-hidden="true">
                      {renderSampleCategoryDetails(category)}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        </section>

        <section className="card desktop-evidence-panel" aria-label="Category evidence">
          {renderSampleCategoryDetails(selectedCategory)}
        </section>
      </div>

      <CodeAnalysisSection
        analysis={SAMPLE_CODE_ANALYSIS}
        label="Sample code analysis"
      />

      <DependenciesSection
        analysis={SAMPLE_DEPENDENCIES}
        label="Sample dependencies"
      />

      {showExportDialog && (
        <ExportReportDialog
          snapshot={sampleSnapshot}
          isSample={true}
          comparison={null}
          onClose={() => setShowExportDialog(false)}
        />
      )}
    </div>
  )
}
