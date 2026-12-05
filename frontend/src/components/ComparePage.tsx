import { useState, type FormEvent } from 'react'
import { compareCategoryScore, compareOverallScores } from '../comparison'
import type { ToolkitRoute } from '../router'
import type { RepositoryInspectResponse } from '../types'
import type { GenerateTicketHandler } from '../useFindingExplanation'
import { isValidGitHubRepoUrl } from './HomePage'
import { SecurityComparisonTab } from './SecurityComparisonTab'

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
  onAddRepositoryUrl: (url: string, commitSha?: string) => void;
  onRetrySlot: (id: string) => void;
  onRemoveSlot: (id: string) => void;
  onUseAnalyzerSnapshot: () => void;
  onTrySampleComparison: () => void;
  onTrySampleSecurityTrend?: () => void;
  onGenerateTicket?: GenerateTicketHandler;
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
  onTrySampleSecurityTrend,
  onGenerateTicket,
  onNavigate,
}: ComparePageProps) {
  const [repoUrl, setRepoUrl] = useState('')
  const [commitShaInput, setCommitShaInput] = useState('')
  const [activeTab, setActiveTab] = useState<'complexity' | 'security'>('complexity')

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
    onAddRepositoryUrl(repoUrl.trim(), commitShaInput.trim() || undefined)
    setRepoUrl('')
    setCommitShaInput('')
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
            <div className="project-field">
              <label htmlFor="compare-commit-sha" className="label">
                Commit SHA (optional)
              </label>
              <input
                id="compare-commit-sha"
                type="text"
                className="input"
                placeholder="Default branch HEAD"
                value={commitShaInput}
                onChange={(event) => setCommitShaInput(event.target.value)}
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
          <section className="card" aria-label="Compared repositories">
            <h2 className="section-heading">Snapshots ({slots.length}/3)</h2>
            <ul className="compare-status-list">
              {slots.map((slot) => {
                const data = slot.data
                const complexity = data?.complexity ?? null
                const isBaseline = baselineSlot?.id === slot.id
                const overallComparison =
                  data && baselineSlot && !isBaseline
                    ? compareOverallScores(complexity, baselineSlot.data.complexity)
                    : null
                return (
                  <li key={slot.id} className="compare-status-item">
                    <div className="compare-status-main">
                      <h3 className="compare-repo-title">
                        {data ? data.repository : slot.repoUrl || 'Repository'}
                      </h3>
                      {data && (
                        <span className="compare-status-meta">
                          <code>{data.shortSha}</code>
                          {complexity ? ` · ${complexity.scoringVersion}` : ''}
                          {complexity?.provisional && (
                            <>
                              {' '}
                              <span className="badge badge-partial">
                                Provisional ({complexity.measuredWeightCoverage}% coverage)
                              </span>
                            </>
                          )}
                        </span>
                      )}
                      {overallComparison && !overallComparison.comparable && overallComparison.reason && (
                        <span className="compare-incomparable-note">{overallComparison.reason}</span>
                      )}
                      {slot.status === 'loading' && (
                        <span className="compare-status-meta">Analyzing repository snapshot...</span>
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
                    </div>
                    <div className="compare-status-actions">
                      {slot.status === 'success' && data && (
                        isBaseline ? (
                          <span className="badge">Baseline</span>
                        ) : (
                          <button
                            type="button"
                            className="button-secondary button-compact"
                            onClick={() => onSelectBaseline(slot.id)}
                          >
                            Set as baseline
                          </button>
                        )
                      )}
                      <button
                        type="button"
                        className="button-secondary button-compact"
                        onClick={() => onRemoveSlot(slot.id)}
                      >
                        Remove
                      </button>
                    </div>
                  </li>
                )
              })}
            </ul>
          </section>

          {successfulSlots.length > 0 && (
            <div className="dashboard-tabs" role="tablist" aria-label="Comparison views">
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'complexity'}
                className={`dashboard-tab ${activeTab === 'complexity' ? 'dashboard-tab-active' : ''}`}
                onClick={() => setActiveTab('complexity')}
              >
                Complexity Comparison
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'security'}
                className={`dashboard-tab ${activeTab === 'security' ? 'dashboard-tab-active' : ''}`}
                onClick={() => setActiveTab('security')}
              >
                Security Comparison
              </button>
            </div>
          )}

          {activeTab === 'security' ? (
            <SecurityComparisonTab
              snapshots={successfulSlots.map((s) => s.data)}
              baselineCommitSha={baselineSlot?.data.commitSha ?? null}
              onSelectBaselineBySha={(sha) => {
                const match = successfulSlots.find((s) => s.data.commitSha === sha)
                if (match) onSelectBaseline(match.id)
              }}
              onTrySampleSecurityTrend={onTrySampleSecurityTrend}
              onGenerateTicket={onGenerateTicket}
            />
          ) : (
          successfulSlots.length > 0 && (
            <>
              <section className="card" aria-label="Score comparison chart">
                <div className="draft-header">
                  <div>
                    <h2 className="section-heading">Overall Complexity Chart</h2>
                    <p className="subtitle">
                      Visual comparison of measured overall complexity scores across loaded snapshots.
                    </p>
                  </div>
                </div>
                <div className="chart-bars">
                  {successfulSlots.map((slot) => {
                    const isBaseline = baselineSlot?.id === slot.id
                    const score = slot.data.complexity?.overallScore ?? null
                    const diff =
                      baselineSlot && !isBaseline
                        ? compareOverallScores(slot.data.complexity ?? null, baselineSlot.data.complexity)
                        : null
                    return (
                      <div key={slot.id} className="compare-chart-row">
                        <div className="compare-chart-label">
                          <span className="mono">{slot.data.repository}</span>
                          <span className="hint mono">@{slot.data.shortSha}</span>
                          {isBaseline && <span className="badge badge-violet">Baseline</span>}
                        </div>
                        <div className="chart-track">
                          <div
                            className={`chart-fill ${isBaseline ? 'chart-fill-violet' : 'chart-fill-blue'}`}
                            style={{ width: score === null ? '0%' : `${Math.max(4, Math.min(100, score))}%` }}
                          />
                        </div>
                        <div className="compare-chart-score mono">
                          {score === null ? 'N/A' : `${score}/100`}
                          {diff && diff.comparable && diff.deltaText && (
                            <span className="hint"> ({diff.deltaText})</span>
                          )}
                        </div>
                      </div>
                    )
                  })}
                </div>
              </section>

              <section className="card" aria-label="Category comparison">
                <h2 className="section-heading">Side-by-Side Comparison</h2>
              <div className="table-scroll">
                <table className="compare-table">
                  <thead>
                    <tr>
                      <th>Metric / Category</th>
                      {successfulSlots.map((slot) => {
                        const isBaseline = baselineSlot?.id === slot.id
                        return (
                          <th
                            key={slot.id}
                            className={isBaseline ? 'compare-col-baseline' : undefined}
                          >
                            <div className="compare-th-content">
                              <span>{slot.data.repository}</span>
                              {isBaseline && <span className="badge">Baseline</span>}
                            </div>
                          </th>
                        )
                      })}
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td>
                        <strong>Snapshot</strong>
                      </td>
                      {successfulSlots.map((slot) => {
                        const isBaseline = baselineSlot?.id === slot.id
                        return (
                          <td
                            key={slot.id}
                            className={isBaseline ? 'compare-col-baseline' : undefined}
                          >
                            <code>{slot.data.shortSha}</code> ·{' '}
                            {slot.data.complexity ? slot.data.complexity.scoringVersion : 'No rubric'}
                          </td>
                        )
                      })}
                    </tr>
                    <tr>
                      <td>
                        <strong>Overall Score</strong>
                      </td>
                      {successfulSlots.map((slot) => {
                        const complexity = slot.data.complexity ?? null
                        const isBaseline = baselineSlot?.id === slot.id
                        const overallComparison =
                          baselineSlot && !isBaseline
                            ? compareOverallScores(complexity, baselineSlot.data.complexity)
                            : null
                        return (
                          <td
                            key={slot.id}
                            className={isBaseline ? 'compare-col-baseline' : undefined}
                          >
                            <div className="compare-cell-score">
                              {complexity?.overallScore !== null && complexity?.overallScore !== undefined ? (
                                <strong>{complexity.overallScore} / 100</strong>
                              ) : (
                                <span>Not measured</span>
                              )}
                              {overallComparison?.comparable && overallComparison.deltaText && (
                                <span className="compare-delta-pill">{overallComparison.deltaText}</span>
                              )}
                            </div>
                            {overallComparison && !overallComparison.comparable && overallComparison.reason && (
                              <p className="compare-incomparable-note">{overallComparison.reason}</p>
                            )}
                          </td>
                        )
                      })}
                    </tr>
                    <tr>
                      <td>
                        <strong>Difficulty Band</strong>
                      </td>
                      {successfulSlots.map((slot) => {
                        const complexity = slot.data.complexity ?? null
                        const isBaseline = baselineSlot?.id === slot.id
                        return (
                          <td
                            key={slot.id}
                            className={isBaseline ? 'compare-col-baseline' : undefined}
                          >
                            {complexity?.difficultyBand ? (
                              <span className="badge">{complexity.difficultyBand}</span>
                            ) : (
                              <span>Not measured</span>
                            )}
                          </td>
                        )
                      })}
                    </tr>
                    <tr>
                      <td>
                        <strong>Weight Coverage</strong>
                      </td>
                      {successfulSlots.map((slot) => {
                        const complexity = slot.data.complexity ?? null
                        const isBaseline = baselineSlot?.id === slot.id
                        return (
                          <td
                            key={slot.id}
                            className={isBaseline ? 'compare-col-baseline' : undefined}
                          >
                            {complexity ? (
                              <div className="stack-pills">
                                <span className="compare-mono">{complexity.measuredWeightCoverage}%</span>
                                {complexity.provisional && (
                                  <span className="badge badge-partial">Provisional</span>
                                )}
                              </div>
                            ) : (
                              <span>Not measured</span>
                            )}
                          </td>
                        )
                      })}
                    </tr>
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
                            const isBaseline = baselineSlot?.id === slot.id
                            const cat = slot.data.complexity?.categories.find(
                              (c) => c.id === catMeta.id,
                            )
                            const isMeasured = cat?.status === 'MEASURED' && cat.score !== null
                            const delta =
                              baselineSlot && baselineSlot.id !== slot.id
                                ? compareCategoryScore(cat, baselineCategory)
                                : null

                            return (
                              <td
                                key={slot.id}
                                className={isBaseline ? 'compare-col-baseline' : undefined}
                              >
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
            </>
          )
          )}
        </>
      )}
    </div>
  )
}
