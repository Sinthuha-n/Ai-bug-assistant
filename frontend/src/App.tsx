import { useEffect, useState, type FormEvent } from 'react'
import { formatDraftAsMarkdown } from './markdown'
import { SAMPLE_DRAFT, SAMPLE_REPORT_TEXT } from './sampleDraft'
import type { DraftBugReportResponse } from './types'

type DraftSource = 'sample' | 'ai'

interface AppProps {
  isDemoMode?: boolean
}

export default function App({
  isDemoMode = import.meta.env.VITE_DEMO_MODE === 'true',
}: AppProps) {
  const [reportText, setReportText] = useState('')
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [draft, setDraft] = useState<DraftBugReportResponse | null>(null)
  const [draftSource, setDraftSource] = useState<DraftSource | null>(null)
  const [copied, setCopied] = useState(false)
  const [exportError, setExportError] = useState<string | null>(null)

  const isBlank = reportText.trim().length === 0

  useEffect(() => {
    if (!copied) {
      return
    }
    const timer = window.setTimeout(() => setCopied(false), 2000)
    return () => window.clearTimeout(timer)
  }, [copied])

  async function requestDraft() {
    if (isBlank || isLoading) {
      return
    }

    setIsLoading(true)
    setError(null)

    try {
      const response = await fetch('/api/bug-reports/draft', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ reportText }),
      })

      if (!response.ok) {
        let message = `Request failed with status ${response.status}.`
        try {
          const errorBody = await response.json()
          if (typeof errorBody?.message === 'string' && errorBody.message.trim()) {
            message = errorBody.message
          }
        } catch {
          // Ignore non-JSON error responses and keep the status-based message.
        }
        throw new Error(message)
      }

      const data: DraftBugReportResponse = await response.json()
      setDraft(data)
      setDraftSource('ai')
      setCopied(false)
      setExportError(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to generate draft. Please try again.')
    } finally {
      setIsLoading(false)
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (isDemoMode) {
      return
    }
    void requestDraft()
  }

  function handleTrySample() {
    setReportText(SAMPLE_REPORT_TEXT)
    setDraft({
      ...SAMPLE_DRAFT,
      missingQuestions: [...SAMPLE_DRAFT.missingQuestions],
    })
    setDraftSource('sample')
    setError(null)
    setCopied(false)
    setExportError(null)
  }

  function updateDraft(patch: Partial<DraftBugReportResponse>) {
    if (!draft) {
      return
    }
    setDraft({ ...draft, ...patch })
    setCopied(false)
    setExportError(null)
  }

  async function handleCopyMarkdown() {
    if (!draft) {
      return
    }

    setCopied(false)
    setExportError(null)

    const markdown = formatDraftAsMarkdown(draft)

    try {
      if (!navigator.clipboard?.writeText) {
        throw new Error('Clipboard API unavailable')
      }
      await navigator.clipboard.writeText(markdown)
      setCopied(true)
    } catch {
      setExportError('Could not copy to clipboard. You can still download bug-report.md.')
    }
  }

  function handleDownloadMarkdown() {
    if (!draft) {
      return
    }

    const markdown = formatDraftAsMarkdown(draft)
    const blob = new Blob([markdown], { type: 'text/markdown;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = 'bug-report.md'
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    URL.revokeObjectURL(url)
  }

  return (
    <div className="page">
      <header className="header">
        <p className="eyebrow">Planora</p>
        <h1>AI Bug Report Assistant</h1>
        <p className="subtitle">
          Paste a rough bug report to generate an editable ticket draft and follow-up questions.
        </p>
      </header>

      <main className="layout">
        <section className="card">
          <form onSubmit={handleSubmit} className="stack">
            <label htmlFor="report-text" className="label">
              Rough Bug Report
            </label>
            <textarea
              id="report-text"
              className="textarea"
              rows={6}
              placeholder="e.g., Moved a task to In Progress on the Kanban board, refreshed the page, and it jumped back to To Do."
              value={reportText}
              onChange={(event) => setReportText(event.target.value)}
            />
            <div className="actions">
              <button
                type="button"
                className={isDemoMode ? 'button-primary' : 'button-secondary'}
                onClick={handleTrySample}
                disabled={isLoading}
              >
                Try sample
              </button>
              {!isDemoMode && (
                <button
                  type="submit"
                  className="button-primary"
                  disabled={isBlank || isLoading}
                >
                  {isLoading ? 'Generating...' : 'Generate Draft'}
                </button>
              )}
            </div>
            {isDemoMode && (
              <p className="demo-note">
                Static demo mode: live AI generation is available when running the backend locally.
              </p>
            )}
          </form>

          {error && (
            <div className="error-banner" role="alert">
              <div>
                <strong>Could not generate draft</strong>
                <p>{error}</p>
              </div>
              <button
                type="button"
                className="button-retry"
                onClick={() => void requestDraft()}
                disabled={isBlank || isLoading}
              >
                Retry
              </button>
            </div>
          )}
        </section>

        {draft && (
          <section className="card" aria-label="Generated ticket draft">
            <div className="draft-header">
              <h2>Ticket Draft</h2>
              <span className="badge">
                {draftSource === 'sample' ? 'Sample draft' : 'AI-generated draft'}
              </span>
            </div>

            <div className="stack">
              <div>
                <label htmlFor="draft-title" className="label">
                  Title
                </label>
                <input
                  id="draft-title"
                  type="text"
                  className="input"
                  value={draft.title}
                  onChange={(event) => updateDraft({ title: event.target.value })}
                />
              </div>

              <div>
                <label htmlFor="draft-actual" className="label">
                  Actual Behaviour
                </label>
                <textarea
                  id="draft-actual"
                  className="textarea"
                  rows={3}
                  value={draft.actualBehaviour}
                  onChange={(event) => updateDraft({ actualBehaviour: event.target.value })}
                />
              </div>

              <div>
                <label htmlFor="draft-expected" className="label">
                  Expected Behaviour
                </label>
                <textarea
                  id="draft-expected"
                  className="textarea"
                  rows={3}
                  value={draft.expectedBehaviour}
                  onChange={(event) => updateDraft({ expectedBehaviour: event.target.value })}
                />
              </div>

              <div>
                <h3 className="label">Missing Questions</h3>
                {draft.missingQuestions.length > 0 ? (
                  <ul className="questions-list">
                    {draft.missingQuestions.map((question, index) => (
                      <li key={index}>{question}</li>
                    ))}
                  </ul>
                ) : (
                  <p className="empty-questions">No follow-up questions needed.</p>
                )}
              </div>

              <div className="draft-actions">
                <button
                  type="button"
                  className="button-secondary"
                  onClick={() => void handleCopyMarkdown()}
                >
                  {copied ? 'Copied' : 'Copy Markdown'}
                </button>
                <button
                  type="button"
                  className="button-secondary"
                  onClick={handleDownloadMarkdown}
                >
                  Download .md
                </button>
              </div>

              {exportError && (
                <div className="error-banner" role="alert">
                  <div>
                    <strong>Copy failed</strong>
                    <p>{exportError}</p>
                  </div>
                </div>
              )}
            </div>
          </section>
        )}
      </main>
    </div>
  )
}
