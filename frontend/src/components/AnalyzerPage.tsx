import { useState } from 'react'
import { SAMPLE_ANALYSIS } from '../sampleAnalysis'
import type { MetricStatus, RepositoryInspectResponse } from '../types'

interface AnalyzerPageProps {
  inspectedRepo?: RepositoryInspectResponse | null
  onShowSample?: () => void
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

export function AnalyzerPage({ inspectedRepo, onShowSample }: AnalyzerPageProps) {
  const [selectedCategoryId, setSelectedCategoryId] = useState(
    SAMPLE_ANALYSIS.categories[0].id,
  )

  if (inspectedRepo) {
    return (
      <div className="layout">
        <section className="card" aria-label="Live repository snapshot">
          <div className="draft-header">
            <div>
              <h1>Repository Snapshot</h1>
              <p className="subtitle repo-name">{inspectedRepo.repository}</p>
            </div>
            <span className="badge">Live snapshot</span>
          </div>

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

          <p className="demo-note snapshot-note">
            Complexity scoring for real repositories is coming in the next milestone. Only repository metadata and non-generated file paths are shown here.
          </p>

          {inspectedRepo.truncated && (
            <div className="warning-banner" role="status">
              <strong>Incomplete tree:</strong>{' '}
              {inspectedRepo.truncationNotice || 'The repository file list was truncated.'}
            </div>
          )}

          {onShowSample && (
            <div className="snapshot-actions">
              <button
                type="button"
                className="button-secondary"
                onClick={onShowSample}
              >
                View sample analysis
              </button>
            </div>
          )}
        </section>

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
      </div>
    )
  }

  const selectedCategory =
    SAMPLE_ANALYSIS.categories.find((cat) => cat.id === selectedCategoryId) ??
    SAMPLE_ANALYSIS.categories[0]

  return (
    <div className="layout">
      <section className="card">
        <div className="draft-header">
          <div>
            <h1>Project Complexity Analysis</h1>
            <p className="subtitle repo-name">{SAMPLE_ANALYSIS.repository}</p>
          </div>
          <span className="badge">Sample analysis</span>
        </div>

        <div className="analyzer-overview">
          <div className="score-box">
            <span className="preview-label">Overall Score</span>
            <p className="score-value">
              {SAMPLE_ANALYSIS.overallScore}
              <span className="score-max"> / 100</span>
            </p>
            <span className="badge badge-band">{SAMPLE_ANALYSIS.difficultyBand}</span>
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

      <div className="analyzer-grid">
        <section className="card" aria-label="Complexity categories">
          <h2 className="section-heading">Categories</h2>
          <div className="category-list" role="list">
            {SAMPLE_ANALYSIS.categories.map((category) => {
              const isSelected = category.id === selectedCategory.id
              return (
                <button
                  key={category.id}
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
              )
            })}
          </div>
        </section>

        <section className="card" aria-label="Category evidence">
          <div className="draft-header">
            <h2>{selectedCategory.name}</h2>
            <span className="badge">
              {selectedCategory.status === 'not_measured'
                ? 'Not measured'
                : `${selectedCategory.score} / 100`}
            </span>
          </div>

          <p className="subtitle">{selectedCategory.summary}</p>

          {selectedCategory.observedSignal && (
            <p className="observed-callout">{selectedCategory.observedSignal}</p>
          )}

          <div className="evidence-list">
            {selectedCategory.evidence.map((item) => (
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
        </section>
      </div>
    </div>
  )
}
