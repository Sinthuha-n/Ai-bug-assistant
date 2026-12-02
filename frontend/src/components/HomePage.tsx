import { useState } from 'react'
import type { ToolkitRoute } from '../router'

interface HomePageProps {
  onNavigate: (route: ToolkitRoute) => void
}

export function HomePage({ onNavigate }: HomePageProps) {
  const [repoUrl, setRepoUrl] = useState('')

  return (
    <div className="layout">
      <section className="card hero-card">
        <h1>Software Project Complexity Analyzer</h1>
        <p className="subtitle">
          Inspect repository architecture, external integrations, data layers, and observed security signals before diving into a codebase.
        </p>

        <div className="stack home-form">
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
              onChange={(event) => setRepoUrl(event.target.value)}
            />
          </div>

          <div className="actions home-actions">
            <button
              type="button"
              className="button-primary"
              onClick={() => onNavigate('/analyzer')}
            >
              Try sample
            </button>
            <button
              type="button"
              className="button-secondary"
              disabled
            >
              Analyze
            </button>
          </div>

          <p className="demo-note">
            Live GitHub repository analysis is coming in the next milestone. Use <strong>Try sample</strong> to explore a full sample report now.
          </p>
        </div>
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
