import type { FormEvent, MouseEvent } from 'react'
import type { ToolkitRoute } from '../router'
import { SAMPLE_ANALYSIS } from '../sampleAnalysis'
import { SAMPLE_COMPARISON_SNAPSHOTS } from '../sampleComparison'
import { SAMPLE_DRAFT, SAMPLE_REPORT_TEXT } from '../sampleDraft'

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
  const previewCategories = SAMPLE_ANALYSIS.categories.slice(0, 3)
  const sampleEvidencePath =
    SAMPLE_ANALYSIS.categories[0]?.evidence[0]?.paths[0] ?? 'backend/pom.xml'

  const baselineSnapshot = SAMPLE_COMPARISON_SNAPSHOTS[0]
  const targetSnapshot = SAMPLE_COMPARISON_SNAPSHOTS[1]

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (canAnalyze) {
      onAnalyze()
    }
  }

  function handleScrollToAnalyzer(event: MouseEvent<HTMLAnchorElement>) {
    event.preventDefault()
    const section = document.getElementById('analyzer-section')
    if (section && typeof section.scrollIntoView === 'function') {
      section.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }
    const input = document.getElementById('repo-url')
    if (input instanceof HTMLInputElement) {
      input.focus({ preventScroll: true })
    }
  }

  return (
    <div className="landing-page">
      <section className="landing-band" aria-label="Product overview">
        <div className="landing-container hero-split">
          <div className="hero-copy">
            <p className="hero-eyebrow">Developer Toolkit</p>
            <h1 className="hero-headline">See what’s inside a codebase.</h1>
            <p className="hero-lead">
              Inspect public GitHub snapshots, estimate implementation complexity with file-level evidence, compare repositories side by side, and turn rough bug reports into structured tickets.
            </p>

            <div className="hero-actions">
              <a
                href="#analyzer-section"
                className="button-primary link-button"
                onClick={handleScrollToAnalyzer}
              >
                Analyze a repo
              </a>
              <button
                type="button"
                className="button-secondary"
                onClick={onTrySample}
                disabled={isInspecting}
              >
                Try sample
              </button>
            </div>
          </div>

          <aside className="hero-visual-card" aria-label="Sample analysis preview">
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
              <span className="home-preview-score-label">Overall complexity score</span>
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

            <div className="hero-evidence-row">
              <span className="hero-evidence-label">File evidence</span>
              <code className="hero-evidence-path">{sampleEvidencePath}</code>
            </div>

            <a
              href="/analyzer"
              className="home-preview-link"
              onClick={(event) => {
                event.preventDefault()
                onTrySample()
              }}
            >
              <span>Explore full sample result</span>
              <span aria-hidden="true">→</span>
            </a>
          </aside>
        </div>
      </section>

      <section className="landing-band landing-band-lavender" aria-label="Compare repositories feature">
        <div className="landing-container feature-split">
          <div className="feature-copy">
            <p className="feature-eyebrow feature-eyebrow-violet">Side-by-side comparison</p>
            <h2 className="feature-heading">Compare repositories</h2>
            <p className="feature-description">
              Benchmark two or three repository snapshots against a chosen baseline. Inspect category score differences, measured weight coverage, and file-level evidence in one aligned table.
            </p>
            <a
              href="/compare"
              className="feature-link"
              onClick={(event) => {
                event.preventDefault()
                onNavigate('/compare')
              }}
            >
              <span>Open Compare</span>
              <span aria-hidden="true">→</span>
            </a>
          </div>

          <div className="feature-visual-card" aria-label="Sample comparison preview">
            <div className="compare-preview-grid">
              <div className="compare-preview-col">
                <div className="compare-preview-top">
                  <span className="badge">Baseline</span>
                  <span className="mono compare-preview-sha">{baselineSnapshot.shortSha}</span>
                </div>
                <p className="compare-preview-repo mono">{baselineSnapshot.repository}</p>
                <p className="compare-preview-score">
                  {baselineSnapshot.complexity?.overallScore}
                  <span> / 100</span>
                </p>
                <span className="badge badge-muted">
                  {baselineSnapshot.complexity?.difficultyBand}
                </span>
              </div>

              <div className="compare-preview-col compare-preview-col-highlight">
                <div className="compare-preview-top">
                  <span className="compare-delta-pill">+50 pts Codebase Size</span>
                  <span className="mono compare-preview-sha">{targetSnapshot.shortSha}</span>
                </div>
                <p className="compare-preview-repo mono">{targetSnapshot.repository}</p>
                <p className="compare-preview-score">
                  {targetSnapshot.complexity?.overallScore}
                  <span> / 100</span>
                </p>
                <span className="badge badge-lavender">
                  {targetSnapshot.complexity?.difficultyBand}
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="landing-band landing-band-mint" aria-label="Bug Assistant feature">
        <div className="landing-container feature-split feature-split-reversed">
          <div className="feature-visual-card" aria-label="Sample bug report transformation preview">
            <div className="bug-preview-stack">
              <div className="bug-preview-box">
                <span className="home-preview-kicker">Rough bug report</span>
                <p className="bug-preview-raw">{SAMPLE_REPORT_TEXT}</p>
              </div>
              <div className="bug-preview-arrow" aria-hidden="true">↓</div>
              <div className="bug-preview-box bug-preview-box-structured">
                <div className="home-preview-header">
                  <span className="home-preview-kicker">Structured draft</span>
                  <span className="badge badge-mint">Ready to export</span>
                </div>
                <p className="bug-preview-title">{SAMPLE_DRAFT.title}</p>
                <p className="bug-preview-meta">
                  <strong>Actual:</strong> {SAMPLE_DRAFT.actualBehaviour}
                </p>
                <p className="bug-preview-meta">
                  <strong>Expected:</strong> {SAMPLE_DRAFT.expectedBehaviour}
                </p>
              </div>
            </div>
          </div>

          <div className="feature-copy">
            <p className="feature-eyebrow feature-eyebrow-mint">Triage &amp; Markdown export</p>
            <h2 className="feature-heading">Turn bug reports into tickets</h2>
            <p className="feature-description">
              Paste rough or mixed Tamil-English bug reports to generate editable ticket drafts with follow-up questions, duplicate search, and clean Markdown export.
            </p>
            <a
              href="/bug-assistant"
              className="feature-link"
              onClick={(event) => {
                event.preventDefault()
                onNavigate('/bug-assistant')
              }}
            >
              <span>Open Bug Assistant</span>
              <span aria-hidden="true">→</span>
            </a>
          </div>
        </div>
      </section>

      <section id="analyzer-section" className="landing-band" aria-label="Interactive repository analyzer">
        <div className="landing-container">
          <div className="analyzer-cta-box">
            <div className="analyzer-cta-header">
              <h2>Analyze a repository</h2>
              <p className="subtitle">
                Enter any public GitHub repository URL to inspect its default-branch snapshot, metrics, and complexity score.
              </p>
            </div>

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
        </div>
      </section>

      <footer className="landing-footer">
        <div className="landing-container landing-footer-inner">
          <div className="landing-footer-brand">
            <span className="brand">
              <span className="brand-mark" aria-hidden="true">◆</span>
              <span>Dev Toolkit</span>
            </span>
            <p className="landing-footer-note">
              Repository complexity analysis &amp; AI bug report drafting.
            </p>
          </div>

          <nav className="landing-footer-links" aria-label="Footer navigation">
            <a
              href="/"
              onClick={(event) => {
                event.preventDefault()
                onNavigate('/')
              }}
            >
              Home
            </a>
            <a
              href="/analyzer"
              onClick={(event) => {
                event.preventDefault()
                onNavigate('/analyzer')
              }}
            >
              Analyzer
            </a>
            <a
              href="/compare"
              onClick={(event) => {
                event.preventDefault()
                onNavigate('/compare')
              }}
            >
              Compare
            </a>
            <a
              href="/bug-assistant"
              onClick={(event) => {
                event.preventDefault()
                onNavigate('/bug-assistant')
              }}
            >
              Bug Assistant
            </a>
            <a
              href="https://github.com/Sinthuha-n/Ai-bug-assistant"
              target="_blank"
              rel="noreferrer"
            >
              GitHub Repo ↗
            </a>
          </nav>
        </div>
      </footer>
    </div>
  )
}
