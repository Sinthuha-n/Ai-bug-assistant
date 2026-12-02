import { useState, type FormEvent } from 'react'
import type { DraftBugReportResponse } from './types'

export default function App() {
  const [reportText, setReportText] = useState('')
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [draft, setDraft] = useState<DraftBugReportResponse | null>(null)

  const isBlank = reportText.trim().length === 0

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
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to generate draft. Please try again.')
    } finally {
      setIsLoading(false)
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    void requestDraft()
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
                type="submit"
                className="button-primary"
                disabled={isBlank || isLoading}
              >
                {isLoading ? 'Generating...' : 'Generate Draft'}
              </button>
            </div>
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
              <span className="badge">AI-generated draft</span>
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
                  onChange={(event) =>
                    setDraft({ ...draft, title: event.target.value })
                  }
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
                  onChange={(event) =>
                    setDraft({ ...draft, actualBehaviour: event.target.value })
                  }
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
                  onChange={(event) =>
                    setDraft({ ...draft, expectedBehaviour: event.target.value })
                  }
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
            </div>
          </section>
        )}
      </main>
    </div>
  )
}
