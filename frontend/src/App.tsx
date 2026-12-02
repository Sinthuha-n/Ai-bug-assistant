import { useEffect, useState, type FormEvent } from 'react'
import { formatDraftAsMarkdown } from './markdown'
import { SAMPLE_DRAFT, SAMPLE_REPORT_TEXT } from './sampleDraft'
import type { DraftBugReportResponse, QuestionAnswer } from './types'

type DraftSource = 'sample' | 'ai'

interface AppProps {
  isDemoMode?: boolean
}

async function readErrorMessage(response: Response): Promise<string> {
  let message = `Request failed with status ${response.status}.`
  try {
    const errorBody = await response.json()
    if (typeof errorBody?.message === 'string' && errorBody.message.trim()) {
      message = errorBody.message
    }
  } catch {
    // Ignore non-JSON error responses and keep the status-based message.
  }
  return message
}

export default function App({
  isDemoMode = import.meta.env.VITE_DEMO_MODE === 'true',
}: AppProps) {
  const [reportText, setReportText] = useState('')
  const [sourceReportText, setSourceReportText] = useState('')
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [draft, setDraft] = useState<DraftBugReportResponse | null>(null)
  const [draftSource, setDraftSource] = useState<DraftSource | null>(null)
  const [answers, setAnswers] = useState<Record<number, string>>({})
  const [isRefining, setIsRefining] = useState(false)
  const [refineError, setRefineError] = useState<string | null>(null)
  const [refinedPreview, setRefinedPreview] = useState<DraftBugReportResponse | null>(null)
  const [copied, setCopied] = useState(false)
  const [exportError, setExportError] = useState<string | null>(null)

  const isBlank = reportText.trim().length === 0
  const showRefinementControls = !isDemoMode && draftSource === 'ai'
  const hasAnyAnswer =
    draft !== null &&
    draft.missingQuestions.some((_, index) => (answers[index] ?? '').trim().length > 0)

  useEffect(() => {
    if (!copied) {
      return
    }
    const timer = window.setTimeout(() => setCopied(false), 2000)
    return () => window.clearTimeout(timer)
  }, [copied])

  async function requestDraft() {
    if (isBlank || isLoading || isRefining) {
      return
    }

    setIsLoading(true)
    setError(null)
    const submittedReport = reportText

    try {
      const response = await fetch('/api/bug-reports/draft', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ reportText: submittedReport }),
      })

      if (!response.ok) {
        throw new Error(await readErrorMessage(response))
      }

      const data: DraftBugReportResponse = await response.json()
      setDraft(data)
      setSourceReportText(submittedReport)
      setDraftSource('ai')
      setAnswers({})
      setRefineError(null)
      setRefinedPreview(null)
      setCopied(false)
      setExportError(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to generate draft. Please try again.')
    } finally {
      setIsLoading(false)
    }
  }

  async function requestRefinement() {
    if (!draft || !showRefinementControls || !hasAnyAnswer || isLoading || isRefining) {
      return
    }

    const answeredPairs: QuestionAnswer[] = draft.missingQuestions
      .map((question, index) => ({
        question,
        answer: (answers[index] ?? '').trim(),
      }))
      .filter((item) => item.answer.length > 0)

    if (answeredPairs.length === 0) {
      return
    }

    setIsRefining(true)
    setRefineError(null)

    try {
      const response = await fetch('/api/bug-reports/refine', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          reportText: sourceReportText || reportText,
          currentDraft: draft,
          answers: answeredPairs,
        }),
      })

      if (!response.ok) {
        throw new Error(await readErrorMessage(response))
      }

      const refined: DraftBugReportResponse = await response.json()
      setRefinedPreview(refined)
    } catch (err) {
      setRefineError(
        err instanceof Error ? err.message : 'Unable to refine draft. Please try again.',
      )
    } finally {
      setIsRefining(false)
    }
  }

  function handleApplyRefinedDraft() {
    if (!refinedPreview) {
      return
    }
    setDraft(refinedPreview)
    setRefinedPreview(null)
    setAnswers({})
    setRefineError(null)
    setCopied(false)
    setExportError(null)
  }

  function handleDismissPreview() {
    setRefinedPreview(null)
    setRefineError(null)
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
    setSourceReportText(SAMPLE_REPORT_TEXT)
    setDraft({
      ...SAMPLE_DRAFT,
      missingQuestions: [...SAMPLE_DRAFT.missingQuestions],
    })
    setDraftSource('sample')
    setAnswers({})
    setRefineError(null)
    setRefinedPreview(null)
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
                  <ul className={showRefinementControls ? 'questions-answer-list' : 'questions-list'}>
                    {draft.missingQuestions.map((question, index) => (
                      <li key={index} className={showRefinementControls ? 'question-item' : undefined}>
                        <span>{question}</span>
                        {showRefinementControls && (
                          <input
                            type="text"
                            className="input answer-input"
                            aria-label={`Answer for: ${question}`}
                            placeholder="Optional answer..."
                            value={answers[index] ?? ''}
                            onChange={(event) =>
                              setAnswers({ ...answers, [index]: event.target.value })
                            }
                          />
                        )}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="empty-questions">No follow-up questions needed.</p>
                )}

                {showRefinementControls && draft.missingQuestions.length > 0 && (
                  <div className="refine-actions">
                    <button
                      type="button"
                      className="button-primary"
                      onClick={() => void requestRefinement()}
                      disabled={!hasAnyAnswer || isRefining || isLoading}
                    >
                      {isRefining ? 'Refining...' : 'Refine Draft'}
                    </button>
                  </div>
                )}

                {refineError && (
                  <div className="error-banner" role="alert">
                    <div>
                      <strong>Could not refine draft</strong>
                      <p>{refineError}</p>
                    </div>
                    <button
                      type="button"
                      className="button-retry"
                      onClick={() => void requestRefinement()}
                      disabled={!hasAnyAnswer || isRefining || isLoading}
                    >
                      Retry
                    </button>
                  </div>
                )}
              </div>

              {refinedPreview && (
                <section className="preview-panel" aria-label="Refined draft preview">
                  <div className="draft-header">
                    <h3>Refined Draft Preview</h3>
                    <span className="badge">Preview</span>
                  </div>

                  <div className="preview-fields">
                    <div>
                      <span className="preview-label">Title</span>
                      <p className="preview-value">{refinedPreview.title}</p>
                    </div>
                    <div>
                      <span className="preview-label">Actual Behaviour</span>
                      <p className="preview-value">{refinedPreview.actualBehaviour}</p>
                    </div>
                    <div>
                      <span className="preview-label">Expected Behaviour</span>
                      <p className="preview-value">
                        {refinedPreview.expectedBehaviour || '—'}
                      </p>
                    </div>
                    <div>
                      <span className="preview-label">Remaining Questions</span>
                      {refinedPreview.missingQuestions.length > 0 ? (
                        <ul className="questions-list">
                          {refinedPreview.missingQuestions.map((q, i) => (
                            <li key={i}>{q}</li>
                          ))}
                        </ul>
                      ) : (
                        <p className="empty-questions">No follow-up questions remaining.</p>
                      )}
                    </div>
                  </div>

                  <div className="draft-actions">
                    <button
                      type="button"
                      className="button-secondary"
                      onClick={handleDismissPreview}
                    >
                      Dismiss
                    </button>
                    <button
                      type="button"
                      className="button-primary"
                      onClick={handleApplyRefinedDraft}
                    >
                      Apply refined draft
                    </button>
                  </div>
                </section>
              )}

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
