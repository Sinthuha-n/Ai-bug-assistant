import { useEffect, useRef, useState, type MouseEvent } from 'react'
import { readAuthSessionFromCallbackOrStorage } from './auth'
import { AnalyzerPage } from './components/AnalyzerPage'
import { BugAssistantPage, type BugAssistantProps } from './components/BugAssistantPage'
import { ComparePage, type CompareSlot } from './components/ComparePage'
import { HomePage } from './components/HomePage'
import { ReportsPage } from './components/ReportsPage'
import { SecurityPage } from './components/SecurityPage'
import { DevToolkitLogo } from './components/VisualPrimitives'
import { normalizeRoute, type ToolkitRoute } from './router'
import { SAMPLE_SECURITY_EXPLANATIONS, SAMPLE_SECURITY_TICKETS } from './sampleAnalysis'
import { SAMPLE_COMPARISON_SNAPSHOTS } from './sampleComparison'
import { SAMPLE_COMPARISON_SNAPSHOTS, SAMPLE_SECURITY_TREND_SNAPSHOTS } from './sampleComparison'
import type {
  ExplainSecurityFindingRequest,
  ExplainSecurityFindingResponse,
  RepositoryInspectResponse,
  SecurityFixTicketResponse,
} from './types'

const NAV_ITEMS: Array<{ route: ToolkitRoute; label: string }> = [
  { route: '/', label: 'Home' },
  { route: '/analyzer', label: 'Analyzer' },
  { route: '/security', label: 'Security' },
  { route: '/compare', label: 'Compare' },
  { route: '/bug-assistant', label: 'Bug Assistant' },
  { route: '/reports', label: 'Reports' },
]

export interface AppProps extends BugAssistantProps {
  initialRoute?: ToolkitRoute
}

export default function App({ initialRoute, ...bugAssistantProps }: AppProps) {
  const isDemoMode = bugAssistantProps.isDemoMode ?? import.meta.env.VITE_DEMO_MODE === 'true'
  const isHostedMode = bugAssistantProps.isHostedMode ?? import.meta.env.VITE_HOSTED_MODE === 'true'
  const apiBaseUrl = bugAssistantProps.apiBaseUrl ?? import.meta.env.VITE_API_BASE_URL ?? ''

  const [route, setRoute] = useState<ToolkitRoute>(() =>
    initialRoute ?? normalizeRoute(window.location.pathname),
  )
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [repoUrl, setRepoUrl] = useState('')
  const [isInspecting, setIsInspecting] = useState(false)
  const [inspectError, setInspectError] = useState<string | null>(null)
  const [inspectedRepo, setInspectedRepo] = useState<RepositoryInspectResponse | null>(null)
  const [compareSlots, setCompareSlots] = useState<CompareSlot[]>([])
  const [baselineId, setBaselineId] = useState<string | null>(null)
  const [securityTicketDraft, setSecurityTicketDraft] = useState<SecurityFixTicketResponse | null>(null)
  const explanationCacheRef = useRef<Record<string, ExplainSecurityFindingResponse>>({})

  useEffect(() => {
    const handlePopState = () => {
      setRoute(normalizeRoute(window.location.pathname))
    }
    window.addEventListener('popstate', handlePopState)
    return () => window.removeEventListener('popstate', handlePopState)
  }, [])

  function navigate(target: ToolkitRoute) {
    setMobileMenuOpen(false)
    if (target === route && window.location.pathname === target) {
      return
    }
    window.history.pushState(null, '', target)
    setRoute(target)
    if (typeof window.scrollTo === 'function') {
      window.scrollTo({ top: 0, behavior: 'auto' })
    }
  }

  function handleNavClick(event: MouseEvent<HTMLAnchorElement>, target: ToolkitRoute) {
    event.preventDefault()
    navigate(target)
  }

  function handleTrySampleAnalysis() {
    setInspectedRepo(null)
    setInspectError(null)
    navigate('/analyzer')
  }

  async function fetchRepositorySnapshot(targetUrl: string): Promise<RepositoryInspectResponse> {
    async function fetchRepositorySnapshot(
      targetUrl: string,
      commitSha?: string,
    ): Promise<RepositoryInspectResponse> {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      }
      const session =
        bugAssistantProps.initialAuthSession !== undefined
          ? bugAssistantProps.initialAuthSession
          : isHostedMode
            ? readAuthSessionFromCallbackOrStorage()
            : null
      if (session?.token) {
        headers.Authorization = `Bearer ${session.token}`
      }

      const endpoint = apiBaseUrl
        ? `${apiBaseUrl.replace(/\/$/, '')}/api/repositories/inspect`
        : '/api/repositories/inspect'

      const response = await fetch(endpoint, {
        method: 'POST',
        headers,
        body: JSON.stringify({ repositoryUrl: targetUrl }),
        body: JSON.stringify(
          commitSha ? { repositoryUrl: targetUrl, commitSha } : { repositoryUrl: targetUrl },
        ),
      })

      if (!response.ok) {
        let message = `Request failed with status ${response.status}.`
        try {
          const errorBody = await response.json()
          if (typeof errorBody?.message === 'string' && errorBody.message.trim()) {
            message = errorBody.message
          }
        } catch {
          // Ignore non-JSON error responses and keep status-based message.
        }
        throw new Error(message)
      }

      return (await response.json()) as RepositoryInspectResponse
    }

    async function handleExplainSecurityFinding(
      request: ExplainSecurityFindingRequest,
    ): Promise<ExplainSecurityFindingResponse> {
      if (isDemoMode || request.commitSha === 'sample') {
        const sample = SAMPLE_SECURITY_EXPLANATIONS[request.findingId]
        if (sample) {
          return sample
        }
        return {
          findingId: request.findingId,
          findingType: request.findingType,
          category: request.findingType === 'DEPENDENCY' ? 'Dependency Vulnerability' : 'Static Security Finding',
          severity: 'MEDIUM',
          confidence: 'MEDIUM',
          filePath: request.filePath ?? null,
          startLine: request.startLine ?? null,
          endLine: request.startLine ?? null,
          packageName: request.packageName ?? null,
          affectedVersion: null,
          verifiedFixedVersions: [],
          advisoryAliases: [],
          advisoryReferences: [],
          sanitizedEvidence: '',
          simpleExplanation: `Sample offline explanation for ${request.findingId}.`,
          securityImpact: 'Review this finding against your runtime usage and input validation.',
          detectionReason: `Detected ${request.findingId} in sample repository data.`,
          remediationSteps: ['Review the affected file or dependency manifest and apply the recommended fix.'],
          suggestedCorrection: '',
          verificationChecklist: ['Re-run tests after applying the fix.'],
          limitationsAndQuestions: ['Sample offline explanation.'],
          aiGenerated: false,
          cached: false,
        }
      }

      const cacheKey = [
        request.repository,
        request.commitSha,
        request.findingType,
        request.findingId,
        request.filePath ?? '',
        request.startLine ?? 0,
        request.packageName ?? '',
      ].join(':')

      const existing = explanationCacheRef.current[cacheKey]
      if (existing) {
        return { ...existing, cached: true }
      }

      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      }
      const session =
        bugAssistantProps.initialAuthSession !== undefined
          ? bugAssistantProps.initialAuthSession
          : isHostedMode
            ? readAuthSessionFromCallbackOrStorage()
            : null
      if (session?.token) {
        headers.Authorization = `Bearer ${session.token}`
      }

      const endpoint = apiBaseUrl
        ? `${apiBaseUrl.replace(/\/$/, '')}/api/repositories/security/explain`
        : '/api/repositories/security/explain'

      const response = await fetch(endpoint, {
        method: 'POST',
        headers,
        body: JSON.stringify(request),
      })

      if (!response.ok) {
        let message = `Request failed with status ${response.status}.`
        try {
          const errorBody = await response.json()
          if (typeof errorBody?.message === 'string' && errorBody.message.trim()) {
            message = errorBody.message
          }
        } catch {
          // Ignore non-JSON error responses.
        }
        throw new Error(message)
      }

      const data = (await response.json()) as ExplainSecurityFindingResponse
      explanationCacheRef.current[cacheKey] = data
      return data
    }

    async function handleGenerateSecurityTicket(
      request: ExplainSecurityFindingRequest,
    ): Promise<void> {
      if (isDemoMode || request.commitSha === 'sample') {
        const sample = SAMPLE_SECURITY_TICKETS[request.findingId]
        const ticket: SecurityFixTicketResponse = sample ?? {
          repository: request.repository || 'Sinthuha-n/ai-bug-assistant',
          commitSha: 'sample',
          findingId: request.findingId,
          findingType: request.findingType,
          category: request.findingType === 'DEPENDENCY' ? 'Dependency Vulnerability' : 'Security Finding',
          originalSeverity: 'MEDIUM',
          confidence: 'MEDIUM',
          packageName: request.packageName ?? null,
          affectedVersion: null,
          verifiedFixedVersions: [],
          advisoryReferences: [],
          filePath: request.filePath ?? null,
          startLine: request.startLine ?? null,
          endLine: request.startLine ?? null,
          sanitizedEvidence: '',
          title: `[Security] Address ${request.findingId}`,
          problemDescription: `Sample offline fix ticket for ${request.findingId}.`,
          securityImpact: 'Review this finding against runtime usage and input validation.',
          affectedLocationsSummary: request.filePath ?? 'Repository snapshot',
          recommendedRemediation: 'Apply the recommended fix and verify with tests.',
          acceptanceCriteria: ['Finding is resolved in Repository Analyzer.'],
          verificationChecklist: ['Re-run tests and security scan.'],
          limitationsAndNotes: ['Sample prewritten security fix ticket for offline demo mode.'],
          aiGenerated: false,
        }
        setSecurityTicketDraft(ticket)
        navigate('/bug-assistant')
        return
      }

      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      }
      const session =
        bugAssistantProps.initialAuthSession !== undefined
          ? bugAssistantProps.initialAuthSession
          : isHostedMode
            ? readAuthSessionFromCallbackOrStorage()
            : null
      if (session?.token) {
        headers.Authorization = `Bearer ${session.token}`
      }

      const endpoint = apiBaseUrl
        ? `${apiBaseUrl.replace(/\/$/, '')}/api/repositories/security/ticket`
        : '/api/repositories/security/ticket'

      const response = await fetch(endpoint, {
        method: 'POST',
        headers,
        body: JSON.stringify(request),
      })

      if (!response.ok) {
        let message = `Request failed with status ${response.status}.`
        try {
          const errorBody = await response.json()
          if (typeof errorBody?.message === 'string' && errorBody.message.trim()) {
            message = errorBody.message
          }
        } catch {
          // Ignore non-JSON error responses.
        }
        throw new Error(message)
      }

      const ticket = (await response.json()) as SecurityFixTicketResponse
      setSecurityTicketDraft(ticket)
      navigate('/bug-assistant')
    }

    async function handleAnalyzeRepository() {
      if (isDemoMode || isInspecting || !repoUrl.trim()) {
        return
      }

      setIsInspecting(true)
      setInspectError(null)

      try {
        const data = await fetchRepositorySnapshot(repoUrl.trim())
        setInspectedRepo(data)
        navigate('/analyzer')
      } catch (err) {
        setInspectError(
          err instanceof Error ? err.message : 'Unable to inspect repository. Please try again.',
        )
      } finally {
        setIsInspecting(false)
      }
    }

    async function runCompareFetch(slotId: string, targetUrl: string) {
      async function runCompareFetch(slotId: string, targetUrl: string, commitSha?: string) {
        try {
          const data = await fetchRepositorySnapshot(targetUrl)
          const data = await fetchRepositorySnapshot(targetUrl, commitSha)
          setCompareSlots((prev) =>
            prev.map((slot) =>
              slot.id === slotId ? { ...slot, status: 'success', error: null, data } : slot,
            ),
          )
          setBaselineId((prev) => prev ?? slotId)
        } catch (err) {
          const message =
            err instanceof Error ? err.message : 'Unable to inspect repository. Please try again.'
          setCompareSlots((prev) =>
            prev.map((slot) =>
              slot.id === slotId ? { ...slot, status: 'error', error: message } : slot,
            ),
          )
        }
      }

  async function handleAnalyzeRepository(redirectTarget: ToolkitRoute = '/analyzer') {
    if (isDemoMode || isInspecting || !repoUrl.trim()) {
      return
    }
        function handleRetryCompareSlot(slotId: string) {
          const target = compareSlots.find((s) => s.id === slotId)
          if (!target || target.source !== 'live') {
            return
          }
          setCompareSlots((prev) =>
            prev.map((slot) =>
              slot.id === slotId ? { ...slot, status: 'loading', error: null } : slot,
            ),
          )
          void runCompareFetch(slotId, target.repoUrl)
        }
    try {
      const data = await fetchRepositorySnapshot(repoUrl.trim())
      setInspectedRepo(data)
      navigate(redirectTarget)
    } catch (err) {
      setInspectError(
        err instanceof Error ? err.message : 'Could not inspect this repository.',
      )
    } finally {
      setIsInspecting(false)
    }
  }

        function handleUseAnalyzerSnapshot() {
          if (!inspectedRepo || compareSlots.length >= 3) {
            return
          }
          const alreadyPresent = compareSlots.some(
            (slot) =>
              slot.data?.repository === inspectedRepo.repository &&
              slot.data?.commitSha === inspectedRepo.commitSha,
          )
          if (alreadyPresent) {
            navigate('/compare')
            return
          }
          const slotId = `analyzer-${Date.now()}`
          setCompareSlots((prev) => [
            ...prev,
            {
              id: slotId,
              source: 'live',
              repoUrl: `https://github.com/${inspectedRepo.repository}`,
              status: 'success',
              error: null,
              data: inspectedRepo,
            },
          ])
          setBaselineId((prev) => prev ?? slotId)
          navigate('/compare')
        }

        function handleTrySampleComparison() {
          const sampleSlots: CompareSlot[] = SAMPLE_COMPARISON_SNAPSHOTS.map((snapshot, index) => ({
            id: `sample-${index}`,
            source: 'sample',
            repoUrl: `https://github.com/${snapshot.repository}`,
            status: 'success',
            error: null,
            data: snapshot,
          }))
          setCompareSlots(sampleSlots)
          setBaselineId(sampleSlots[0].id)
        }

        function handleTrySampleSecurityTrend() {
          const trendSlots: CompareSlot[] = SAMPLE_SECURITY_TREND_SNAPSHOTS.map((snapshot, index) => ({
            id: `sample-trend-${index + 1}`,
            source: 'sample',
            repoUrl: `https://github.com/${snapshot.repository}`,
            status: 'success',
            error: null,
            data: snapshot,
          }))
          setCompareSlots(trendSlots)
          setBaselineId(trendSlots[0].id)
        }

        return (
          <div className="toolkit-shell">
            <header className="top-nav-bar">
              <div className="top-nav-inner">
                <a
                  href="/"
                  className="brand"
                  onClick={(event) => handleNavClick(event, '/')}
                >
                  <span className="brand-mark" aria-hidden="true">◆</span>
                  <span>Dev Toolkit</span>
                </a>

                <button
                  type="button"
                  className="nav-menu-toggle"
                  aria-expanded={mobileMenuOpen}
                  aria-controls="toolkit-primary-nav"
                  aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
                  onClick={() => setMobileMenuOpen((prev) => !prev)}
                >
                  <span className="nav-menu-icon" aria-hidden="true">
                    {mobileMenuOpen ? '✕' : '☰'}
                  </span>
                </button>

                <div
                  id="toolkit-primary-nav"
                  className={`nav-panel ${mobileMenuOpen ? 'nav-panel-open' : ''}`}
                >
                  <nav className="nav-links" aria-label="Main navigation">
                    {NAV_ITEMS.map((item) => {
                      const isActive = route === item.route
                      return (
                        <a
                          key={item.route}
                          href={item.route}
                          className={`nav-link ${isActive ? 'nav-link-active' : ''}`}
                          aria-current={isActive ? 'page' : undefined}
                          onClick={(event) => handleNavClick(event, item.route)}
                        >
                          {item.label}
                        </a>
                      )
                    })}
                  </nav>

  function handleTrySampleSecurityTrend() {
    const trendSlots: CompareSlot[] = SAMPLE_SECURITY_TREND_SNAPSHOTS.map((snapshot, index) => ({
      id: `sample-trend-${index + 1}`,
      source: 'sample',
      repoUrl: `https://github.com/${snapshot.repository}`,
      status: 'success',
      error: null,
      data: snapshot,
    }))
    setCompareSlots(trendSlots)
    setBaselineId(trendSlots[0].id)
  }

  return (
    <div className="toolkit-shell">
      <header className="top-nav-bar">
        <div className="top-nav-inner">
          <a
            href="/"
            className="brand"
            onClick={(event) => handleNavClick(event, '/')}
          >
            <DevToolkitLogo />
            <span>Dev Toolkit</span>
          </a>

          <button
            type="button"
            className="nav-menu-toggle"
            aria-expanded={mobileMenuOpen}
            aria-controls="toolkit-primary-nav"
            aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            onClick={() => setMobileMenuOpen((prev) => !prev)}
          >
            <span className="nav-menu-icon" aria-hidden="true">
              {mobileMenuOpen ? '✕' : '☰'}
            </span>
          </button>

          <div
            id="toolkit-primary-nav"
            className={`nav-panel ${mobileMenuOpen ? 'nav-panel-open' : ''}`}
          >
            <nav className="nav-links" aria-label="Main navigation">
              {NAV_ITEMS.map((item) => {
                const isActive = route === item.route
                return (
                  <a
                    key={item.route}
                    href={item.route}
                    className={`nav-link ${isActive ? 'nav-link-active' : ''}`}
                    aria-current={isActive ? 'page' : undefined}
                    onClick={(event) => handleNavClick(event, item.route)}
                  >
                    Try demo
                  </button>
                </div>
              </div>
            </header>

            <main className={route === '/' ? 'page page-landing' : 'page'}>
              {route === '/' && (
                <HomePage
                  repoUrl={repoUrl}
                  onRepoUrlChange={(value) => {
                    setRepoUrl(value)
                    setInspectError(null)
                  }}
                  onAnalyze={() => void handleAnalyzeRepository()}
                  onTrySample={handleTrySampleAnalysis}
                  onNavigate={navigate}
                  isDemoMode={isDemoMode}
                  isInspecting={isInspecting}
                  inspectError={inspectError}
                />
              )}
              {route === '/analyzer' && (
                <AnalyzerPage
                  inspectedRepo={inspectedRepo}
                  isLoading={isInspecting}
                  onShowSample={() => setInspectedRepo(null)}
                  onAddToCompare={inspectedRepo ? handleUseAnalyzerSnapshot : undefined}
                  onExplainFinding={handleExplainSecurityFinding}
                  onGenerateTicket={handleGenerateSecurityTicket}
                />
              )}
              {route === '/compare' && (
                <ComparePage
                  slots={compareSlots}
                  baselineId={baselineId}
                  isDemoMode={isDemoMode}
                  hasAnalyzerSnapshot={inspectedRepo !== null}
                  onSelectBaseline={setBaselineId}
                  onAddRepositoryUrl={handleAddCompareUrl}
                  onRetrySlot={handleRetryCompareSlot}
                  onRemoveSlot={handleRemoveCompareSlot}
                  onUseAnalyzerSnapshot={handleUseAnalyzerSnapshot}
                  onTrySampleComparison={handleTrySampleComparison}
                  onTrySampleSecurityTrend={handleTrySampleSecurityTrend}
                  onGenerateTicket={handleGenerateSecurityTicket}
                  onNavigate={navigate}
                />
              )}
              {route === '/bug-assistant' && (
                <BugAssistantPage
                  {...bugAssistantProps}
                  initialSecurityTicket={securityTicketDraft}
                />
              )}
            </main>
          </div>
        )
      }

      <main className={route === '/' ? 'page page-landing' : 'page'}>
        {route === '/' && (
          <HomePage
            repoUrl={repoUrl}
            onRepoUrlChange={(value) => {
              setRepoUrl(value)
              setInspectError(null)
            }}
            onAnalyze={() => void handleAnalyzeRepository()}
            onTrySample={handleTrySampleAnalysis}
            onNavigate={navigate}
            isDemoMode={isDemoMode}
            isInspecting={isInspecting}
            inspectError={inspectError}
          />
        )}
        {route === '/analyzer' && (
          <AnalyzerPage
            inspectedRepo={inspectedRepo}
            isLoading={isInspecting}
            isDemoMode={isDemoMode}
            repoUrl={repoUrl}
            inspectError={inspectError}
            onRepoUrlChange={(value) => {
              setRepoUrl(value)
              setInspectError(null)
            }}
            onAnalyzeRepo={() => void handleAnalyzeRepository('/analyzer')}
            onShowSample={() => setInspectedRepo(null)}
            onAddToCompare={inspectedRepo ? handleUseAnalyzerSnapshot : undefined}
            onExplainFinding={handleExplainSecurityFinding}
            onGenerateTicket={handleGenerateSecurityTicket}
            onExportLiveReport={handleExportLiveReport}
            onNavigate={navigate}
          />
        )}
        {route === '/security' && (
          <SecurityPage
            inspectedRepo={inspectedRepo}
            isLoading={isInspecting}
            isDemoMode={isDemoMode}
            repoUrl={repoUrl}
            inspectError={inspectError}
            onRepoUrlChange={(value) => {
              setRepoUrl(value)
              setInspectError(null)
            }}
            onAnalyzeRepo={() => void handleAnalyzeRepository('/security')}
            onShowSample={() => setInspectedRepo(null)}
            onExplainFinding={handleExplainSecurityFinding}
            onGenerateTicket={handleGenerateSecurityTicket}
            onNavigate={navigate}
          />
        )}
        {route === '/compare' && (
          <ComparePage
            slots={compareSlots}
            baselineId={baselineId}
            isDemoMode={isDemoMode}
            hasAnalyzerSnapshot={inspectedRepo !== null}
            onSelectBaseline={setBaselineId}
            onAddRepositoryUrl={handleAddCompareUrl}
            onRetrySlot={handleRetryCompareSlot}
            onRemoveSlot={handleRemoveCompareSlot}
            onUseAnalyzerSnapshot={handleUseAnalyzerSnapshot}
            onTrySampleComparison={handleTrySampleComparison}
            onTrySampleSecurityTrend={handleTrySampleSecurityTrend}
            onGenerateTicket={handleGenerateSecurityTicket}
            onNavigate={navigate}
          />
        )}
        {route === '/bug-assistant' && (
          <BugAssistantPage
            {...bugAssistantProps}
            initialSecurityTicket={securityTicketDraft}
          />
        )}
        {route === '/reports' && (
          <ReportsPage
            inspectedRepo={inspectedRepo}
            compareSlots={compareSlots}
            baselineId={baselineId}
            onExportLiveReport={
              inspectedRepo
                ? (_snapshot, reportType, format) => handleExportLiveReport(reportType, format)
                : undefined
            }
            onNavigate={navigate}
          />
        )}
      </main>
    </div>
  )
}
