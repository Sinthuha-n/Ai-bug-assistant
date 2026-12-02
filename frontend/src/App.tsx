import { useEffect, useState, type MouseEvent } from 'react'
import { readAuthSessionFromCallbackOrStorage } from './auth'
import { AnalyzerPage } from './components/AnalyzerPage'
import { BugAssistantPage, type BugAssistantProps } from './components/BugAssistantPage'
import { ComparePage } from './components/ComparePage'
import { HomePage } from './components/HomePage'
import { normalizeRoute, type ToolkitRoute } from './router'
import type { RepositoryInspectResponse } from './types'

const NAV_ITEMS: Array<{ route: ToolkitRoute; label: string }> = [
  { route: '/', label: 'Home' },
  { route: '/analyzer', label: 'Analyzer' },
  { route: '/compare', label: 'Compare' },
  { route: '/bug-assistant', label: 'Bug Assistant' },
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
  const [repoUrl, setRepoUrl] = useState('')
  const [isInspecting, setIsInspecting] = useState(false)
  const [inspectError, setInspectError] = useState<string | null>(null)
  const [inspectedRepo, setInspectedRepo] = useState<RepositoryInspectResponse | null>(null)

  useEffect(() => {
    const handlePopState = () => {
      setRoute(normalizeRoute(window.location.pathname))
    }
    window.addEventListener('popstate', handlePopState)
    return () => window.removeEventListener('popstate', handlePopState)
  }, [])

  function navigate(target: ToolkitRoute) {
    if (target === route && window.location.pathname === target) {
      return
    }
    window.history.pushState(null, '', target)
    setRoute(target)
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

  async function handleAnalyzeRepository() {
    if (isDemoMode || isInspecting || !repoUrl.trim()) {
      return
    }

    setIsInspecting(true)
    setInspectError(null)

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

    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers,
        body: JSON.stringify({ repositoryUrl: repoUrl.trim() }),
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

      const data: RepositoryInspectResponse = await response.json()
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
        </div>
      </header>

      <main className="page">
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
            onShowSample={() => setInspectedRepo(null)}
          />
        )}
        {route === '/compare' && <ComparePage onNavigate={navigate} />}
        {route === '/bug-assistant' && <BugAssistantPage {...bugAssistantProps} />}
      </main>
    </div>
  )
}
