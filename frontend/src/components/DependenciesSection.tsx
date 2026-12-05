import { useMemo, useState } from 'react'
import type { DependencyAnalysisResult, DependencyEntry } from '../types'

interface DependenciesSectionProps {
  analysis: DependencyAnalysisResult
  label: string
}

function formatRelation(relation: string): string {
  if (relation === 'DIRECT') {
    return 'Direct'
  }
  if (relation === 'TRANSITIVE') {
    return 'Transitive'
  }
  return 'Unknown'
}

function formatScope(scope: string): string {
  if (scope === 'RUNTIME') {
    return 'Runtime'
  }
  if (scope === 'DEV') {
    return 'Dev'
  }
  return 'Unknown'
}

function formatDependencyType(dep: DependencyEntry): string {
  const relation = formatRelation(dep.relation)
  const scope = formatScope(dep.scope)
  if (scope === 'Unknown') {
    return relation
  }
  return `${relation} · ${scope}`
}

export function DependenciesSection({ analysis, label }: DependenciesSectionProps) {
  const [searchQuery, setSearchQuery] = useState('')
  const [ecosystemFilter, setEcosystemFilter] = useState('ALL')
  const [typeFilter, setTypeFilter] = useState('ALL')

  const statusLabel =
    analysis.status === 'MEASURED'
      ? 'Measured'
      : analysis.status === 'PARTIAL'
        ? 'Partial'
        : 'Not measured'

  const ecosystems = useMemo(() => {
    const keys = Object.keys(analysis.ecosystemCounts)
    if (keys.length > 0) {
      return keys
    }
    return Array.from(new Set(analysis.dependencies.map((d) => d.ecosystem)))
  }, [analysis.ecosystemCounts, analysis.dependencies])

  const filteredDependencies = useMemo(() => {
    const normalizedQuery = searchQuery.trim().toLowerCase()
    return analysis.dependencies.filter((dep) => {
      if (ecosystemFilter !== 'ALL' && dep.ecosystem !== ecosystemFilter) {
        return false
      }
      if (typeFilter === 'DIRECT' && dep.relation !== 'DIRECT') {
        return false
      }
      if (typeFilter === 'TRANSITIVE' && dep.relation !== 'TRANSITIVE') {
        return false
      }
      if (typeFilter === 'RUNTIME' && dep.scope !== 'RUNTIME') {
        return false
      }
      if (typeFilter === 'DEV' && dep.scope !== 'DEV') {
        return false
      }
      if (typeFilter === 'UNRESOLVED' && dep.versionResolved) {
        return false
      }
      if (!normalizedQuery) {
        return true
      }
      const matchesName = dep.name.toLowerCase().includes(normalizedQuery)
      const matchesFile = dep.evidence.some((ev) =>
        ev.sourceFile.toLowerCase().includes(normalizedQuery),
      )
      const matchesVersion =
        (dep.resolvedVersion ?? '').toLowerCase().includes(normalizedQuery) ||
        (dep.declaredVersion ?? '').toLowerCase().includes(normalizedQuery)
      return matchesName || matchesFile || matchesVersion
    })
  }, [analysis.dependencies, ecosystemFilter, searchQuery, typeFilter])

  return (
    <section className="card" aria-label="Dependencies">
      <div className="draft-header">
        <div>
          <h2>Dependencies</h2>
          <p className="subtitle">{analysis.note}</p>
        </div>
        <div className="stack-pills">
          <span className="badge">{label}</span>
          <span
            className={`badge ${
              analysis.status === 'PARTIAL'
                ? 'badge-partial'
                : analysis.status === 'NOT_MEASURED'
                  ? 'badge-muted'
                  : ''
            }`}
          >
            {statusLabel}
          </span>
        </div>
      </div>

      <div className="dependency-summary-grid">
        <div className="dependency-stat-chip">
          <span className="preview-label">Total Packages</span>
          <strong className="dependency-stat-value">{analysis.totalDependencies}</strong>
        </div>
        <div className="dependency-stat-chip">
          <span className="preview-label">Direct</span>
          <strong className="dependency-stat-value">{analysis.directCount}</strong>
        </div>
        <div className="dependency-stat-chip">
          <span className="preview-label">Transitive</span>
          <strong className="dependency-stat-value">{analysis.transitiveCount}</strong>
        </div>
        <div className="dependency-stat-chip">
          <span className="preview-label">Runtime / Dev</span>
          <strong className="dependency-stat-value">
            {analysis.runtimeCount} / {analysis.devCount}
          </strong>
        </div>
        <div className="dependency-stat-chip">
          <span className="preview-label">Unresolved Versions</span>
          <strong className="dependency-stat-value">{analysis.unresolvedVersionCount}</strong>
        </div>
      </div>

      {ecosystems.length > 0 && (
        <div className="dependency-ecosystems" aria-label="Ecosystem breakdown">
          <span className="preview-label">Ecosystems:</span>
          <div className="stack-pills">
            {ecosystems.map((eco) => (
              <span key={eco} className="stack-pill">
                {eco}: {analysis.ecosystemCounts[eco] ?? 0}
              </span>
            ))}
          </div>
        </div>
      )}

      {analysis.unsupportedFormats.length > 0 && (
        <div className="warning-banner" role="status">
          <strong>Unsupported manifest formats ({analysis.unsupportedFormats.length}):</strong>{' '}
          {analysis.unsupportedFormats.map((path, index) => (
            <span key={path}>
              {index > 0 ? ', ' : ''}
              <code>{path}</code>
            </span>
          ))}
        </div>
      )}

      {analysis.parseFailures.length > 0 && (
        <div className="warning-banner" role="status">
          <strong>Manifest parse issues ({analysis.parseFailures.length}):</strong>
          <ul className="evidence-paths">
            {analysis.parseFailures.map((failure) => (
              <li key={failure.filePath}>
                <code>{failure.filePath}</code> — {failure.reason}
              </li>
            ))}
          </ul>
        </div>
      )}

      {analysis.dependencies.length > 0 ? (
        <>
          <div className="dependency-filters">
            <label className="dependency-filter-field dependency-search-field">
              <span className="preview-label">Search</span>
              <input
                type="search"
                aria-label="Search dependencies"
                placeholder="Search package, version, or source file..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </label>

            <label className="dependency-filter-field">
              <span className="preview-label">Ecosystem</span>
              <select
                aria-label="Filter by ecosystem"
                value={ecosystemFilter}
                onChange={(e) => setEcosystemFilter(e.target.value)}
              >
                <option value="ALL">All ecosystems</option>
                {ecosystems.map((eco) => (
                  <option key={eco} value={eco}>
                    {eco}
                  </option>
                ))}
              </select>
            </label>

            <label className="dependency-filter-field">
              <span className="preview-label">Dependency Type</span>
              <select
                aria-label="Filter by dependency type"
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value)}
              >
                <option value="ALL">All types</option>
                <option value="DIRECT">Direct</option>
                <option value="TRANSITIVE">Transitive</option>
                <option value="RUNTIME">Runtime</option>
                <option value="DEV">Development</option>
                <option value="UNRESOLVED">Unresolved version</option>
              </select>
            </label>
          </div>

          {filteredDependencies.length > 0 ? (
            <div className="table-scroll">
              <table className="dependency-table">
                <thead>
                  <tr>
                    <th scope="col">Package</th>
                    <th scope="col">Version</th>
                    <th scope="col">Dependency Type</th>
                    <th scope="col">Source File</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredDependencies.map((dep) => {
                    const sourceFiles = Array.from(
                      new Set(dep.evidence.map((ev) => ev.sourceFile)),
                    )
                    return (
                      <tr key={`${dep.ecosystem}:${dep.name}:${dep.resolvedVersion ?? 'unresolved'}`}>
                        <td>
                          <div className="dependency-pkg-cell">
                            <code>{dep.name}</code>
                            <span className="stack-pill">{dep.ecosystem}</span>
                          </div>
                        </td>
                        <td>
                          {dep.versionResolved && dep.resolvedVersion ? (
                            <div className="dependency-version-cell">
                              <code>{dep.resolvedVersion}</code>
                              {dep.declaredVersion && dep.declaredVersion !== dep.resolvedVersion && (
                                <span className="dependency-declared-note">
                                  declared {dep.declaredVersion}
                                </span>
                              )}
                            </div>
                          ) : (
                            <div className="dependency-version-cell">
                              <span className="badge badge-partial">Unresolved</span>
                              {dep.declaredVersion && (
                                <span className="dependency-declared-note">
                                  declared {dep.declaredVersion}
                                </span>
                              )}
                            </div>
                          )}
                        </td>
                        <td>{formatDependencyType(dep)}</td>
                        <td>
                          <ul className="dependency-source-list">
                            {sourceFiles.map((filePath) => (
                              <li key={filePath}>
                                <code>{filePath}</code>
                              </li>
                            ))}
                          </ul>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="empty-questions">No dependencies match the current search or filters.</p>
          )}
        </>
      ) : (
        <p className="empty-questions">No dependencies detected in supported manifests.</p>
      )}
    </section>
  )
}
