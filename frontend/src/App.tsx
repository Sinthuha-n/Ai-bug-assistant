import { useEffect, useState, type MouseEvent } from 'react'
import { AnalyzerPage } from './components/AnalyzerPage'
import { BugAssistantPage, type BugAssistantProps } from './components/BugAssistantPage'
import { ComparePage } from './components/ComparePage'
import { HomePage } from './components/HomePage'
import { normalizeRoute, type ToolkitRoute } from './router'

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
  const [route, setRoute] = useState<ToolkitRoute>(() =>
    initialRoute ?? normalizeRoute(window.location.pathname),
  )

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
        {route === '/' && <HomePage onNavigate={navigate} />}
        {route === '/analyzer' && <AnalyzerPage />}
        {route === '/compare' && <ComparePage onNavigate={navigate} />}
        {route === '/bug-assistant' && <BugAssistantPage {...bugAssistantProps} />}
      </main>
    </div>
  )
}
