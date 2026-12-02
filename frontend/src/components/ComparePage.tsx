import type { ToolkitRoute } from '../router'

interface ComparePageProps {
  onNavigate: (route: ToolkitRoute) => void
}

export function ComparePage({ onNavigate }: ComparePageProps) {
  return (
    <div className="layout">
      <section className="card empty-state-card">
        <h1>Compare Repositories</h1>
        <p className="subtitle">
          Side-by-side repository complexity comparison is coming in a later milestone.
        </p>
        <div className="empty-state-actions">
          <a
            href="/analyzer"
            className="button-primary link-button"
            onClick={(event) => {
              event.preventDefault()
              onNavigate('/analyzer')
            }}
          >
            View sample analysis
          </a>
        </div>
      </section>
    </div>
  )
}
