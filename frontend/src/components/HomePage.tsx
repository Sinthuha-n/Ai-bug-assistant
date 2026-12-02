import type { FormEvent } from 'react'
import type { ToolkitRoute } from '../router'

const GITHUB_REPO_URL_PATTERN =
  /^https?:\/\/(?:www\.)?github\.com\/[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?\/[A-Za-z0-9._-]+?(?:\.git)?\/?$/i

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

  return (
    <div className="layout">
      <section className="card hero-card">
        <h1>Software Project Complexity Analyzer</h1>
        <p className="subtitle">
          Inspect a public GitHub repository snapshot or explore a sample complexity analysis before diving into a codebase.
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
            <button
              type="button"
              className={isDemoMode ? 'button-primary' : 'button-secondary'}
              onClick={onTrySample}
              disabled={isInspecting}
            >
              Try sample
            </button>
            <button
              type="submit"
              className={isDemoMode ? 'button-secondary' : 'button-primary'}
              disabled={!canAnalyze}
            >
              {isInspecting ? 'Analyzing...' : 'Analyze'}
            </button>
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
      </section>

      <section className="card shortcut-card" aria-label="Developer tools">
        <div className="shortcut-content">
          <div>
            <h2>AI Bug Assistant</h2>
            <p className="subtitle">
              Turn rough or mixed Tamil-English bug reports into structured, editable drafts with Markdown export.
            </p>
          </div>
          <a
            href="/bug-assistant"
            className="button-secondary link-button"
            onClick={(event) => {
              event.preventDefault()
              onNavigate('/bug-assistant')
            }}
          >
            Open Bug Assistant
          </a>
        </div>
      </section>
    </div>
  )
}
