import { useEffect, useState, type FormEvent } from 'react'
import {
  clearAuthSession,
  readAuthSessionFromCallbackOrStorage,
  startManagedSignIn,
  type AuthSession,
} from '../auth'
import { formatDraftAsMarkdown, formatDraftBodyAsMarkdown } from '../markdown'
import { SAMPLE_DRAFT, SAMPLE_REPORT_TEXT } from '../sampleDraft'
import type {
  DraftBugReportResponse,
  PublishGitHubIssueResponse,
  QuestionAnswer,
  SecurityFixTicketResponse,
  SimilarIssuesResponse,
} from '../types'

type DraftSource = 'sample' | 'ai'

export interface BugAssistantProps {
  isDemoMode?: boolean
  isHostedMode?: boolean
  apiBaseUrl?: string
  hostedDuplicateSearchEnabled?: boolean
  initialAuthSession?: AuthSession | null
  initialSecurityTicket?: SecurityFixTicketResponse | null
  onSignIn?: () => void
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

export function BugAssistantPage({
  isDemoMode = import.meta.env.VITE_DEMO_MODE === 'true',
  isHostedMode = import.meta.env.VITE_HOSTED_MODE === 'true',
  apiBaseUrl = import.meta.env.VITE_API_BASE_URL ?? '',
  hostedDuplicateSearchEnabled = import.meta.env.VITE_HOSTED_DUPLICATE_SEARCH_ENABLED === 'true',
  initialAuthSession,
  initialSecurityTicket,
  onSignIn,
}: BugAssistantProps) {
  const [authSession, setAuthSession] = useState<AuthSession | null>(() =>
    initialAuthSession !== undefined
      ? initialAuthSession
      : isHostedMode
        ? readAuthSessionFromCallbackOrStorage()
        : null,
  )
  const [authError, setAuthError] = useState<string | null>(null)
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
  const [projects, setProjects] = useState<string[]>([])
  const [selectedProjectId, setSelectedProjectId] = useState('planora-web')
  const [isSearchingSimilar, setIsSearchingSimilar] = useState(false)
  const [similarError, setSimilarError] = useState<string | null>(null)
  const [similarResults, setSimilarResults] = useState<SimilarIssuesResponse | null>(null)
  const [githubRepos, setGithubRepos] = useState<string[]>([])
  const [selectedGithubRepo, setSelectedGithubRepo] = useState('')
  const [showPublishPreview, setShowPublishPreview] = useState(false)
  const [isPublishing, setIsPublishing] = useState(false)
  const [publishError, setPublishError] = useState<string | null>(null)
  const [publishedIssue, setPublishedIssue] = useState<PublishGitHubIssueResponse | null>(null)
  const [copied, setCopied] = useState(false)
  const [exportError, setExportError] = useState<string | null>(null)
  const [securityTicketMeta, setSecurityTicketMeta] = useState<SecurityFixTicketResponse | null>(null)

  useEffect(() => {
    if (!initialSecurityTicket) {
      return
    }
    const t = initialSecurityTicket
    const actualParts: string[] = [
      t.problemDescription,
      `Potential security impact: ${t.securityImpact}`,
      `Original severity: ${t.originalSeverity} (${t.findingType === 'DEPENDENCY' ? 'Confirmed advisory' : `Heuristic · ${t.confidence}`})`,
      `Affected location: ${t.affectedLocationsSummary}`,
    ]
    if (t.sanitizedEvidence) {
      actualParts.push(`Sanitized evidence: ${t.sanitizedEvidence}`)
    }
    if (t.advisoryReferences.length > 0) {
      actualParts.push(`Advisory references: ${t.advisoryReferences.join(', ')}`)
    }

    const expectedParts: string[] = [t.recommendedRemediation]
    if (t.verifiedFixedVersions.length > 0) {
      expectedParts.push(`Verified fixed versions: ${t.verifiedFixedVersions.join(', ')}`)
    }
    if (t.acceptanceCriteria.length > 0) {
      expectedParts.push(
        `Acceptance criteria:\n${t.acceptanceCriteria.map((c) => `- ${c}`).join('\n')}`,
      )
    }

    const checklistAndNotes = [...t.verificationChecklist, ...t.limitationsAndNotes]

    setSecurityTicketMeta(t)
    setDraft({
      title: t.title,
      actualBehaviour: actualParts.join('\n\n'),
      expectedBehaviour: expectedParts.join('\n\n'),
      missingQuestions: checklistAndNotes,
    })
    setDraftSource(t.aiGenerated ? 'ai' : 'sample')
    setReportText(
      `Security finding ${t.findingId} (${t.originalSeverity}) in ${t.repository} @ ${t.commitSha.slice(0, 7)}: ${t.affectedLocationsSummary}`,
    )
    setSourceReportText(
      `Security finding ${t.findingId} (${t.originalSeverity}) in ${t.repository} @ ${t.commitSha.slice(0, 7)}`,
    )
    setError(null)
    setPublishError(null)
    setPublishedIssue(null)
    setShowPublishPreview(false)
  }, [initialSecurityTicket])

  const isBlank = reportText.trim().length === 0
  const canUseLiveAi = !isDemoMode && (!isHostedMode || authSession !== null)
  const showLiveOnlyControls = !isDemoMode && draftSource === 'ai'
  const showRefinementControls = showLiveOnlyControls && canUseLiveAi
  const showDuplicateSearchControls =
    showLiveOnlyControls && (!isHostedMode || hostedDuplicateSearchEnabled)
  const showGitHubPublishControls = showLiveOnlyControls && !isHostedMode

  function buildApiUrl(path: string): string {
    return apiBaseUrl ? `${apiBaseUrl.replace(/\/$/, '')}${path}` : path
  }

  function buildAuthHeaders(includeJson = false): Record<string, string> {
    const headers: Record<string, string> = {}
    if (includeJson) {
      headers['Content-Type'] = 'application/json'
    }
    if (authSession?.token) {
      headers.Authorization = `Bearer ${authSession.token}`
    }
    return headers
  }
  const hasAnyAnswer =
    draft !== null &&
    draft.missingQuestions.some((_, index) => (answers[index] ?? '').trim().length > 0)
  const hasSearchableDraftText =
    draft !== null &&
    [draft.title, draft.actualBehaviour, draft.expectedBehaviour].some(
      (value) => value.trim().length > 0,
    )

  useEffect(() => {
    if (isDemoMode || draftSource !== 'ai') {
      return
    }
    let cancelled = false
    if (!isHostedMode || hostedDuplicateSearchEnabled) {
      fetch(buildApiUrl('/api/projects'), { headers: buildAuthHeaders() })
        .then((res) => (res.ok ? res.json() : null))
        .then((data: unknown) => {
          if (cancelled || !Array.isArray(data)) {
            return
          }
          const list = data.filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
          setProjects(list)
          if (list.length > 0 && !list.includes(selectedProjectId)) {
            setSelectedProjectId(list[0])
          }
        })
        .catch(() => {
          // Ignore project list errors; user can still type a project ID.
        })
    }
    if (!isHostedMode) {
      fetch(buildApiUrl('/api/github/repositories'))
        .then((res) => (res.ok ? res.json() : null))
        .then((data: unknown) => {
          if (cancelled || !Array.isArray(data)) {
            return
          }
          const repos = data.filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
          setGithubRepos(repos)
          if (repos.length > 0 && !repos.includes(selectedGithubRepo)) {
            setSelectedGithubRepo(repos[0])
          }
        })
        .catch(() => {
          // Ignore GitHub repository list errors until publish is attempted.
        })
    }
    return () => {
      cancelled = true
    }
  }, [isDemoMode, isHostedMode, hostedDuplicateSearchEnabled, draftSource, authSession])

  useEffect(() => {
    if (!copied) {
      return
    }
    const timer = window.setTimeout(() => setCopied(false), 2000)
    return () => window.clearTimeout(timer)
  }, [copied])

  async function requestDraft() {
    if (isBlank || isLoading || isRefining || !canUseLiveAi) {
      return
    }

    setIsLoading(true)
    setError(null)
    const submittedReport = reportText

    try {
      const response = await fetch(buildApiUrl('/api/bug-reports/draft'), {
        method: 'POST',
        headers: buildAuthHeaders(true),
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
      setSimilarResults(null)
      setSimilarError(null)
      setShowPublishPreview(false)
      setPublishError(null)
      setPublishedIssue(null)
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
      const response = await fetch(buildApiUrl('/api/bug-reports/refine'), {
        method: 'POST',
        headers: buildAuthHeaders(true),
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

  async function handleConfirmPublish() {
    if (!draft || !showLiveOnlyControls || !selectedGithubRepo || !draft.title.trim() || isPublishing) {
      return
    }

    setIsPublishing(true)
    setPublishError(null)

    try {
      const response = await fetch('/api/github/issues', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          repository: selectedGithubRepo,
          title: draft.title.trim(),
          body: formatDraftBodyAsMarkdown(draft).trim(),
        }),
      })

      if (!response.ok) {
        throw new Error(await readErrorMessage(response))
      }

      const data: PublishGitHubIssueResponse = await response.json()
      setPublishedIssue(data)
      setShowPublishPreview(false)
    } catch (err) {
      setPublishError(
        err instanceof Error ? err.message : 'Unable to publish issue to GitHub.',
      )
    } finally {
      setIsPublishing(false)
    }
  }

  async function handleFindSimilarIssues() {
    if (
      !draft ||
      !showLiveOnlyControls ||
      !selectedProjectId.trim() ||
      !hasSearchableDraftText ||
      isSearchingSimilar
    ) {
      return
    }

    setIsSearchingSimilar(true)
    setSimilarError(null)

    try {
      const response = await fetch(buildApiUrl('/api/issues/similar'), {
        method: 'POST',
        headers: buildAuthHeaders(true),
        body: JSON.stringify({
          projectId: selectedProjectId.trim(),
          title: draft.title,
          actualBehaviour: draft.actualBehaviour,
          expectedBehaviour: draft.expectedBehaviour,
        }),
      })

      if (!response.ok) {
        throw new Error(await readErrorMessage(response))
      }

      const data: SimilarIssuesResponse = await response.json()
      setSimilarResults(data)
    } catch (err) {
      setSimilarError(
        err instanceof Error ? err.message : 'Unable to search for similar issues.',
      )
    } finally {
      setIsSearchingSimilar(false)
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
    setSourceReportText(SAMPLE_REPORT_TEXT)
    setDraft({
      ...SAMPLE_DRAFT,
      missingQuestions: [...SAMPLE_DRAFT.missingQuestions],
    })
    setDraftSource('sample')
    setAnswers({})
    setRefineError(null)
    setRefinedPreview(null)
    setSimilarResults(null)
    setSimilarError(null)
    setShowPublishPreview(false)
    setPublishError(null)
    setPublishedIssue(null)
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

  function handleSignInClick() {
    setAuthError(null)
    if (onSignIn) {
      onSignIn()
      return
    }
    if (!startManagedSignIn()) {
      setAuthError('Sign-in provider is not configured for this build.')
    }
  }

  function handleSignOutClick() {
    clearAuthSession()
    setAuthSession(null)
    setAuthError(null)
  }

  return (
    <div className="layout">
      <section className="page-intro">
        <div className="header-top">
          <div>
            <h1>AI Bug Assistant</h1>
            <p className="subtitle">
              Paste a rough bug report to generate an editable ticket draft and follow-up questions.
            </p>
          </div>
          {isHostedMode && !isDemoMode && (
            <div className="auth-controls">
              {authSession ? (
                <>
                  <span className="auth-status">
                    Signed in{authSession.label ? ` as ${authSession.label}` : ''}
                  </span>
                  <button
                    type="button"
                    className="button-secondary"
                    onClick={handleSignOutClick}
                  >
                    Sign out
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  className="button-primary"
                  onClick={handleSignInClick}
                >
                  Sign in
                </button>
              )}
            </div>
          )}
        </div>
        {authError && (
          <p className="auth-error" role="alert">
            {authError}
          </p>
        )}
      </section>

      <div className="bug-assistant-grid">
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
                  disabled={isBlank || isLoading || !canUseLiveAi}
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
            {!isDemoMode && isHostedMode && !authSession && (
              <p className="demo-note">
                Sign in to generate or refine live AI drafts. You can try the sample workflow without signing in.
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

        {draft ? (
          <section className="card" aria-label="Generated ticket draft">
            <div className="draft-header">
              <h2>Ticket Draft</h2>
              <div className="stack-pills">
                <span className="badge">
                  {draftSource === 'sample' ? 'Sample draft' : 'AI-generated draft'}
                </span>
                {securityTicketMeta && (
                  <span className="badge badge-partial">
                    Security Ticket · {securityTicketMeta.originalSeverity}
                  </span>
                )}
              </div>
            </div>

            {securityTicketMeta && (
              <div className="ai-explain-evidence-box" aria-label="Security ticket source reference">
                <strong>Source Finding:</strong> <code>{securityTicketMeta.findingId}</code> (
                {securityTicketMeta.category}) in <code>{securityTicketMeta.repository}</code> @{' '}
                <code>{securityTicketMeta.commitSha.slice(0, 7)}</code> ·{' '}
                <code>{securityTicketMeta.affectedLocationsSummary}</code>
              </div>
            )}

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

              {showDuplicateSearchControls && (
                <section className="duplicates-panel" aria-label="Duplicate issue search">
                  <div className="duplicates-controls">
                    <div className="project-field">
                      <label htmlFor="project-select" className="label">
                        Project
                      </label>
                      {projects.length > 0 ? (
                        <select
                          id="project-select"
                          className="input"
                          value={selectedProjectId}
                          onChange={(event) => {
                            setSelectedProjectId(event.target.value)
                            setSimilarResults(null)
                            setSimilarError(null)
                          }}
                        >
                          {projects.map((project) => (
                            <option key={project} value={project}>
                              {project}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <input
                          id="project-select"
                          type="text"
                          className="input"
                          placeholder="e.g., planora-web"
                          value={selectedProjectId}
                          onChange={(event) => {
                            setSelectedProjectId(event.target.value)
                            setSimilarResults(null)
                            setSimilarError(null)
                          }}
                        />
                      )}
                    </div>

                    <button
                      type="button"
                      className="button-secondary"
                      onClick={() => void handleFindSimilarIssues()}
                      disabled={
                        !selectedProjectId.trim() ||
                        !hasSearchableDraftText ||
                        isSearchingSimilar
                      }
                    >
                      {isSearchingSimilar ? 'Searching...' : 'Find similar issues'}
                    </button>
                  </div>

                  {similarError && (
                    <div className="error-banner" role="alert">
                      <div>
                        <strong>Could not find similar issues</strong>
                        <p>{similarError}</p>
                      </div>
                    </div>
                  )}

                  {similarResults && (
                    <div className="duplicates-results">
                      <div className="draft-header">
                        <h3>Potential duplicates</h3>
                        <span className="badge">
                          {similarResults.searchMode === 'semantic'
                            ? 'Semantic search'
                            : 'Full-text search'}
                        </span>
                      </div>

                      {similarResults.matches.length > 0 ? (
                        <ul className="duplicates-list">
                          {similarResults.matches.slice(0, 3).map((match) => (
                            <li key={`${match.projectId}-${match.issueId}`} className="duplicate-item">
                              <span className="duplicate-id">{match.issueId}</span>
                              {match.url ? (
                                <a
                                  href={match.url}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="duplicate-link"
                                >
                                  {match.title}
                                </a>
                              ) : (
                                <span>{match.title}</span>
                              )}
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p className="empty-questions">No similar issues found in this project.</p>
                      )}
                    </div>
                  )}
                </section>
              )}

              {showGitHubPublishControls && (
                <section className="duplicates-panel" aria-label="Publish to GitHub">
                  <div className="duplicates-controls">
                    <div className="project-field">
                      <label htmlFor="github-repo-select" className="label">
                        GitHub Repository
                      </label>
                      {githubRepos.length > 0 ? (
                        <select
                          id="github-repo-select"
                          className="input"
                          value={selectedGithubRepo}
                          onChange={(event) => {
                            setSelectedGithubRepo(event.target.value)
                            setPublishError(null)
                          }}
                        >
                          {githubRepos.map((repo) => (
                            <option key={repo} value={repo}>
                              {repo}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <p className="empty-questions">
                          No allowed GitHub repositories configured on the backend.
                        </p>
                      )}
                    </div>

                    <button
                      type="button"
                      className="button-secondary"
                      onClick={() => {
                        setShowPublishPreview(true)
                        setPublishError(null)
                      }}
                      disabled={!selectedGithubRepo || !draft.title.trim() || isPublishing}
                    >
                      Publish to GitHub
                    </button>
                  </div>

                  {showPublishPreview && (
                    <section className="preview-panel publish-preview" aria-label="GitHub publish preview">
                      <div className="draft-header">
                        <h3>Confirm GitHub Issue</h3>
                        <span className="badge">{selectedGithubRepo}</span>
                      </div>

                      <div className="preview-fields">
                        <div>
                          <span className="preview-label">Destination Repository</span>
                          <p className="preview-value">{selectedGithubRepo}</p>
                        </div>
                        <div>
                          <span className="preview-label">Issue Title</span>
                          <p className="preview-value">{draft.title.trim()}</p>
                        </div>
                        <div>
                          <span className="preview-label">Markdown Body</span>
                          <pre className="markdown-preview">
                            {formatDraftBodyAsMarkdown(draft).trim() || '(Empty body)'}
                          </pre>
                        </div>
                      </div>

                      <div className="draft-actions">
                        <button
                          type="button"
                          className="button-secondary"
                          onClick={() => setShowPublishPreview(false)}
                          disabled={isPublishing}
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          className="button-primary"
                          onClick={() => void handleConfirmPublish()}
                          disabled={isPublishing}
                        >
                          {isPublishing ? 'Publishing...' : 'Confirm & Create Issue'}
                        </button>
                      </div>
                    </section>
                  )}

                  {publishError && (
                    <div className="error-banner" role="alert">
                      <div>
                        <strong>Could not publish to GitHub</strong>
                        <p>{publishError}</p>
                      </div>
                    </div>
                  )}

                  {publishedIssue && (
                    <div className="success-banner" role="status">
                      <div>
                        <strong>
                          Created GitHub issue #{publishedIssue.issueNumber} in{' '}
                          {publishedIssue.repository}
                        </strong>
                        <p>
                          <a
                            href={publishedIssue.url}
                            target="_blank"
                            rel="noreferrer"
                            className="duplicate-link"
                          >
                            {publishedIssue.url}
                          </a>
                        </p>
                      </div>
                    </div>
                  )}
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
        ) : (
          <section className="card" aria-label="Ticket draft placeholder">
            <h2 className="section-heading">Ticket Draft</h2>
            <p className="empty-questions">
              Paste a bug report on the left or click <strong>Try sample</strong> to preview an editable ticket draft, follow-up questions, and Markdown export.
            </p>
          </section>
        )}
      </div>
    </div>
  )
}
