import { useState, type FormEvent } from 'react'
import { compareCategoryScore, compareOverallScores } from '../comparison'
import type { ToolkitRoute } from '../router'
import type { RepositoryInspectResponse } from '../types'
import { isValidGitHubRepoUrl } from './HomePage'

export interface CompareSlot {
  id: string;
  source: 'sample' | 'live';
  repoUrl: string;
  status: 'loading' | 'success' | 'error';
  error: string | null;
  data: RepositoryInspectResponse | null;
}

interface ComparePageProps {
  slots: CompareSlot[];
  baselineId: string | null;
  isDemoMode: boolean;
  hasAnalyzerSnapshot: boolean;
  onSelectBaseline: (id: string) => void;
  onAddRepositoryUrl: (url: string) => void;
  onRetrySlot: (id: string) => void;
  onRemoveSlot: (id: string) => void;
  onUseAnalyzerSnapshot: () => void;
  onTrySampleComparison: () => void;
  onNavigate: (route: ToolkitRoute) => void;
}

const CATEGORY_ORDER = [
  { id: 'codebase_size', name: 'Codebase Size', weight: 25 },
  { id: 'architecture_signals', name: 'Architecture Signals', weight: 20 },
  { id: 'dependencies', name: 'Dependencies', weight: 20 },
  { id: 'api_surface', name: 'API Surface', weight: 20 },
  { id: 'database_structure', name: 'Database Structure', weight: 15 },
]

export function ComparePage({
  slots,
  baselineId,
  isDemoMode,
  hasAnalyzerSnapshot,
  onSelectBaseline,
  onAddRepositoryUrl,
  onRetrySlot,
  onRemoveSlot,
  onUseAnalyzerSnapshot,
  onTrySampleComparison,
  onNavigate,
}: ComparePageProps) {
  const [repoUrl, setRepoUrl] = useState('')

  const maxReached = slots.length >= 3
  const canAdd = !isDemoMode && !maxReached && isValidGitHubRepoUrl(repoUrl)
  const isSampleComparison = slots.length > 0 && slots.every((slot) => slot.source === 'sample')

  const successfulSlots = slots.filter(
    (slot): slot is CompareSlot & { data: RepositoryInspectResponse } =>
      slot.status === 'success' && slot.data !== null,
  )

  const baselineSlot =
    successfulSlots.find((slot) => slot.id === baselineId) ?? successfulSlots[0] ?? null

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!canAdd) {
      return
    }
    onAddRepositoryUrl(repoUrl.trim())
    setRepoUrl('')
  }

  return (
    <div className="layout">
      <section className="card">
        <div className="draft-header">
          <div>
            <h1>Compare Repositories</h1>
            <p className="subtitle">
              Compare estimated implementation complexity across two or three repository snapshots side by side.
            </p>
          </div>
          {isSampleComparison && <span className="badge">Sample comparison</span>}
        </div>

        <form onSubmit={handleSubmit} className="stack home-form">
          <div className="duplicates-controls">
            <div className="project-field">
              <label htmlFor="compare-repo-url" className="label">
                Add GitHub repository URL ({slots.length}/3)
              </label>
              <input
                id="compare-repo-url"
                type="url"
                className="input"
                placeholder="https://github.com/owner/repository"
                value={repoUrl}
                onChange={(event) => setRepoUrl(event.target.value)}
                disabled={isDemoMode || maxReached}
              />
            </div>
            <button
              type="submit"
              className="button-primary"
              disabled={!canAdd}
            >
              Add & Analyze
            </button>
          </div>

          <div className="actions home-actions">
            <button
              type="button"
              className="button-secondary"
              onClick={onTrySampleComparison}
            >
              Try sample comparison
            </button>
            {hasAnalyzerSnapshot && !maxReached && (
              <button
                type="button"
                className="button-secondary"
                onClick={onUseAnalyzerSnapshot}
              >
                Add current Analyzer result
              </button>
            )}
            <a
              href="/analyzer"
              className="button-secondary link-button"
              onClick={(event) => {
                event.preventDefault()
                onNavigate('/analyzer')
              }}
            >
              Back to Analyzer
            </a>
          </div>

          {isDemoMode && (
            <p className="demo-note">
              Static demo mode: use <strong>Try sample comparison</strong> offline, or run the backend locally to compare live GitHub URLs.
            </p>
          )}
        </form>
      </section>

      {slots.length === 0 ? (
        <section className="card empty-state-card">
          <p className="subtitle">
            No repositories added yet. Click <strong>Try sample comparison</strong> or analyze up to three public GitHub URLs above.
          </p>
        </section>
      ) : (
        <>
          <section className="compare-cards-grid" aria-label="Compared repositories">
            {slots.map((slot) => {
              const data = slot.data
              const complexity = data?.complexity ?? null
              const isBaseline = baselineSlot?.id === slot.id
              const overallComparison =
                data && baselineSlot && !isBaseline
                  ? compareOverallScores(complexity, baselineSlot.data.complexity)
                  : null

              return (
                <article key={slot.id} className="card compare-slot-card">
                  <div className="draft-header">
                    <div>
                      <h2 className="compare-repo-title">
                        {data ? data.repository : slot.repoUrl || 'Repository'}
                      </h2>
                      {data && (
                        <p className="subtitle repo-name">
                          Commit <code>{data.shortSha}</code> ·{' '}
                          {complexity ? `Rubric ${complexity.scoringVersion}` : 'No rubric'}
                        </p>
                      )}
                    </div>
                    <button
                      type="button"
                      className="button-secondary button-compact"
                      onClick={() => onRemoveSlot(slot.id)}
                    >
                      Remove
                    </button>
                  </div>

                  {slot.status === 'loading' && (
                    <p className="subtitle">Analyzing repository snapshot...</p>
                  )}

                  {slot.status === 'error' && (
                    <div className="error-banner" role="alert">
                      <div>
                        <strong>Analysis failed</strong>
                        <p>{slot.error}</p>
                      </div>
                      <button
                        type="button"
                        className="button-retry"
                        onClick={() => onRetrySlot(slot.id)}
                      >
                        Retry
                      </button>
                    </div>
                  )}

                  {slot.status === 'success' && data && (
                    <div className="stack">
                      <div className="score-box">
                        <span className="preview-label">Overall Score</span>
                        <p className="score-value">
                          {complexity?.overallScore !== null && complexity?.overallScore !== undefined ? (
                            <>
                              {complexity.overallScore}
                              <span className="score-max"> / 100</span>
                            </>
                          ) : (
                            <span className="score-max">Not measured</span>
                          )}
                        </p>
                        <div className="stack-pills">
                          {complexity?.difficultyBand && (
                            <span className="badge">{complexity.difficultyBand}</span>
                          )}
                          {complexity?.provisional && (
                            <span className="badge badge-partial">
                              Provisional ({complexity.measuredWeightCoverage}% coverage)
                            </span>
                          )}
                          {complexity && !complexity.provisional && (
                            <span className="badge badge-muted">
                              {complexity.measuredWeightCoverage}% coverage
                            </span>
                          )}
                        </div>
                      </div>

                      {isBaseline ? (
                        <span className="badge">Baseline</span>
                      ) : (
                        <div className="compare-delta-box">
                          {overallComparison?.comparable ? (
                            <p className="delta-highlight">
                              Overall vs baseline: <strong>{overallComparison.deltaText}</strong>
                            </p>
                          ) : (
                            <p className="demo-note snapshot-note">
                              {overallComparison?.reason}
                            </p>
                          )}
                          <button
                            type="button"
                            className="button-secondary button-compact"
                            onClick={() => onSelectBaseline(slot.id)}
                          >
                            Set as baseline
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </article>
              )
            })}
          </section>

          {successfulSlots.length > 0 && (
            <section className="card" aria-label="Category comparison">
              <h2 className="section-heading">Category Comparison</h2>
              <div className="table-scroll">
                <table className="compare-table">
                  <thead>
                    <tr>
                      <th>Category</th>
                      {successfulSlots.map((slot) => (
                        <th key={slot.id}>
                          {slot.data.repository}
                          {baselineSlot?.id === slot.id ? ' (Baseline)' : ''}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {CATEGORY_ORDER.map((catMeta) => {
                      const baselineCategory = baselineSlot?.data.complexity?.categories.find(
                        (c) => c.id === catMeta.id,
                      )
                      return (
                        <tr key={catMeta.id}>
                          <td>
                            <strong>{catMeta.name}</strong>
                            <div className="compare-weight">{catMeta.weight}% weight</div>
                          </td>
                          {successfulSlots.map((slot) => {
                            const cat = slot.data.complexity?.categories.find(
                              (c) => c.id === catMeta.id,
                            )
                            const isMeasured = cat?.status === 'MEASURED' && cat.score !== null
                            const delta =
                              baselineSlot && baselineSlot.id !== slot.id
                                ? compareCategoryScore(cat, baselineCategory)
                                : null

                            return (
                              <td key={slot.id}>
                                <div className="compare-cell-score">
                                  {isMeasured ? `${cat.score} / 100` : 'Not measured'}
                                  {delta && <span className="compare-delta-pill">{delta}</span>}
                                </div>
                                {cat && cat.evidencePaths.length > 0 && (
                                  <ul className="compare-evidence-list">
                                    {cat.evidencePaths.slice(0, 2).map((p) => (
                                      <li key={p}>
                                        <code>{p}</code>
                                      </li>
                                    ))}
                                  </ul>
                                )}
                              </td>
                            )
                          })}
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </>
      )}
    </div>
  )
}
