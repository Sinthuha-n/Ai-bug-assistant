import type { FormEvent } from 'react'
import type { ToolkitRoute } from '../router'
import { SAMPLE_ANALYSIS } from '../sampleAnalysis'

const GITHUB_REPO_URL_PATTERN =
  /^https?:\/\/(?:www\.)?github\.com\/[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?\/[A-Za-z0-9._-]+?(?:\.git)?\/?$/i

const PREVIEW_BAR_ACCENTS = ['lavender', 'mint', 'blue'] as const

export function isValidGitHubRepoUrl(value: string): boolean {
  const trimmed = value.trim()
  if (!trimmed || trimmed.includes('?') || trimmed.includes('#')) {
    return false
  }
  return GITHUB_REPO_URL_PATTERN.test(trimmed)
}

interface HomePageProps {
  repoUrl: string
  onRepoUrlChange: (value: string) => void
  onAnalyze: () => void
  onTrySample: () => void
  onNavigate: (route: ToolkitRoute) => void
  isDemoMode: boolean
  isInspecting: boolean
  inspectError: string | null
}

export function HomePage({
  repoUrl,
  onRepoUrlChange,
  onAnalyze,
  onTrySample,
  onNavigate,
  isDemoMode,
  isInspecting,
  inspectError,
}: HomePageProps) {
  const canAnalyze = !isDemoMode && isValidGitHubRepoUrl(repoUrl) && !isInspecting

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (canAnalyze) {
      onAnalyze()
    }
  }

  const previewCategories = SAMPLE_ANALYSIS.categories.slice(0, 3)

  return (
    <div className="home-layout">
      <section className="home-hero-grid" aria-label="Project Complexity Analyzer">
        <div className="home-hero-copy">
          <h1 className="home-headline">Understand any codebase at a glance</h1>
          <p className="home-lead">
            The Analyzer estimates project complexity from repository evidence—measuring structure, dependencies, API surface, and static code signals.
          </p>

          <form onSubmit={handleSubmit} className="stack home-form">
            <div>
              <label htmlFor="repo-url" className="label">
                GitHub repository URL
              </label>
              <input
                id="repo-url"
                type="url"
                className="input"
                placeholder="https://github.com/owner/repository"
                value={repoUrl}
                onChange={(event) => onRepoUrlChange(event.target.value)}
              />
            </div>

            <div className="actions home-actions">
              {isDemoMode ? (
                <>
                  <button
                    type="button"
                    className="button-primary"
                    onClick={onTrySample}
                    disabled={isInspecting}
                  >
                    Try sample
                  </button>
                  <button
                    type="submit"
                    className="button-secondary"
                    disabled={!canAnalyze}
                  >
                    {isInspecting ? 'Analyzing...' : 'Analyze'}
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="submit"
                    className="button-primary"
                    disabled={!canAnalyze}
                  >
                    {isInspecting ? 'Analyzing...' : 'Analyze'}
                  </button>
                  <button
                    type="button"
                    className="button-secondary"
                    onClick={onTrySample}
                    disabled={isInspecting}
                  >
                    Try sample
                  </button>
                </>
              )}
            </div>

            {isDemoMode ? (
              <p className="demo-note">
                Static demo mode: live repository inspection is available when running the backend locally. Use <strong>Try sample</strong> to explore a sample report.
              </p>
            ) : (
              <p className="demo-note">
                Enter a public <code>https://github.com/owner/repo</code> URL to inspect its default-branch snapshot, or click <strong>Try sample</strong>.
              </p>
            )}
          </form>

          {inspectError && (
            <div className="error-banner" role="alert">
              <div>
                <strong>Could not inspect repository</strong>
                <p>{inspectError}</p>
              </div>
            </div>
          )}
        </div>

        <aside className="home-sample-preview" aria-label="Sample analysis preview">
          <div className="home-preview-header">
            <span className="home-preview-kicker">Sample analysis</span>
            <span className="badge badge-lavender">{SAMPLE_ANALYSIS.difficultyBand}</span>
          </div>

          <p className="home-preview-repo mono">{SAMPLE_ANALYSIS.repository}</p>

          <div className="home-preview-score-row">
            <span className="home-preview-score">
              {SAMPLE_ANALYSIS.overallScore}
              <span className="home-preview-score-max"> / 100</span>
            </span>
            <span className="home-preview-score-label">Overall score</span>
          </div>

          <ul className="home-preview-categories">
            {previewCategories.map((category, index) => {
              const accent = PREVIEW_BAR_ACCENTS[index % PREVIEW_BAR_ACCENTS.length]
              const score = category.score ?? 0
              return (
                <li key={category.id} className="home-preview-category">
                  <div className="home-preview-cat-head">
                    <span className="home-preview-cat-name">{category.name}</span>
                    <span className="home-preview-cat-score mono">{score}/100</span>
                  </div>
                  <div className="home-preview-bar-track" aria-hidden="true">
                    <div
                      className={`home-preview-bar-fill home-preview-bar-${accent}`}
                      style={{ width: `${score}%` }}
                    />
                  </div>
                </li>
              )
            })}
          </ul>

          <a
            href="/analyzer"
            className="home-preview-link"
            onClick={(event) => {
              event.preventDefault()
              onTrySample()
            }}
          >
            <span>Explore sample analysis</span>
            <span aria-hidden="true">→</span>
          </a>
        </aside>
      </section>

      <nav className="home-tool-links" aria-label="Developer tools">
        <a
          href="/compare"
          className="home-tool-row home-tool-row-blue"
          onClick={(event) => {
            event.preventDefault()
            onNavigate('/compare')
          }}
        >
          <span className="home-tool-accent home-tool-accent-blue" aria-hidden="true" />
          <span className="home-tool-copy">
            <strong>Compare repositories</strong>
            <span>Compare complexity scores, category deltas, and evidence across snapshots.</span>
          </span>
          <span className="home-tool-arrow" aria-hidden="true">→</span>
        </a>

        <a
          href="/bug-assistant"
          className="home-tool-row home-tool-row-mint"
          onClick={(event) => {
            event.preventDefault()
            onNavigate('/bug-assistant')
          }}
        >
          <span className="home-tool-accent home-tool-accent-mint" aria-hidden="true" />
          <span className="home-tool-copy">
            <strong>AI Bug Assistant</strong>
            <span>Turn rough or mixed Tamil-English bug reports into structured Markdown drafts.</span>
          </span>
          <span className="home-tool-arrow" aria-hidden="true">→</span>
        </a>
      </nav>
    </div>
  )
}
