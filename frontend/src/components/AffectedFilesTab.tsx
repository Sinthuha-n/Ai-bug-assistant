import { useEffect, useMemo, useState } from 'react'
import type {
  ExplainSecurityFindingRequest,
  FileFindingEntry,
  FileSecurityEntry,
  FileSecurityReportResult,
} from '../types'
import {
  useFindingExplanation,
  useSecurityTicketAction,
  type ExplainHandler,
  type GenerateTicketHandler,
} from '../useFindingExplanation'
import { SecurityExplanationPanel } from './SecurityExplanationPanel'

interface AffectedFilesTabProps {
  report: FileSecurityReportResult
  repository?: string
  onExplainFinding?: ExplainHandler
  onGenerateTicket?: GenerateTicketHandler
}

interface TreeNode {
  name: string
  path: string
  isFolder: boolean
  findingCount: number
  highestSeverity: string
  children: TreeNode[]
  fileEntry?: FileSecurityEntry
  _childMap?: Map<string, TreeNode>
}

function severityRank(severity: string): number {
  switch (severity) {
    case 'CRITICAL':
      return 0
    case 'HIGH':
      return 1
    case 'MEDIUM':
      return 2
    case 'LOW':
      return 3
    default:
      return 4
  }
}

function formatSeverityLabel(severity: string): string {
  switch (severity) {
    case 'CRITICAL':
      return 'Critical'
    case 'HIGH':
      return 'High'
    case 'MEDIUM':
      return 'Medium'
    case 'LOW':
      return 'Low'
    default:
      return 'Unknown'
  }
}

function severityBadgeClass(severity: string): string {
  switch (severity) {
    case 'CRITICAL':
      return 'badge-sev-critical'
    case 'HIGH':
      return 'badge-sev-high'
    case 'MEDIUM':
      return 'badge-sev-medium'
    case 'LOW':
      return 'badge-sev-low'
    default:
      return 'badge-muted'
  }
}

function highestSeverityOf(a: string, b: string): string {
  return severityRank(a) <= severityRank(b) ? a : b
}

function buildFileTree(files: FileSecurityEntry[], sortBy: 'SEVERITY' | 'COUNT'): TreeNode[] {
  const rootMap = new Map<string, TreeNode>()

  for (const file of files) {
    const segments = file.filePath.split('/').filter(Boolean)
    let currentMap = rootMap
    let currentPath = ''

    for (let i = 0; i < segments.length; i++) {
      const seg = segments[i]
      currentPath = currentPath ? `${currentPath}/${seg}` : seg
      const isLast = i === segments.length - 1

      let node = currentMap.get(seg)
      if (!node) {
        node = {
          name: seg,
          path: currentPath,
          isFolder: !isLast,
          findingCount: 0,
          highestSeverity: 'UNKNOWN',
          children: [],
          fileEntry: isLast ? file : undefined,
        }
        currentMap.set(seg, node)
      }

      node.findingCount += file.findingCount
      node.highestSeverity = highestSeverityOf(node.highestSeverity, file.highestSeverity)

      if (!isLast) {
        if (!node._childMap) {
          node._childMap = new Map<string, TreeNode>()
        }
        currentMap = node._childMap
      }
    }
  }

  // Rebuild children arrays cleanly from _childMap
  function finalizeNodes(map: Map<string, TreeNode>): TreeNode[] {
    const list = Array.from(map.values())
    for (const node of list) {
      const childMap = (node as TreeNode & { _childMap?: Map<string, TreeNode> })._childMap
      if (childMap) {
        node.children = finalizeNodes(childMap)
      }
    }
    list.sort((a, b) => {
      if (a.isFolder !== b.isFolder) {
        return a.isFolder ? -1 : 1
      }
      if (sortBy === 'COUNT') {
        if (b.findingCount !== a.findingCount) {
          return b.findingCount - a.findingCount
        }
        return severityRank(a.highestSeverity) - severityRank(b.highestSeverity)
      }
      const sevDiff = severityRank(a.highestSeverity) - severityRank(b.highestSeverity)
      if (sevDiff !== 0) {
        return sevDiff
      }
      if (b.findingCount !== a.findingCount) {
        return b.findingCount - a.findingCount
      }
      return a.name.localeCompare(b.name)
    })
    return list
  }

  return finalizeNodes(rootMap)
}

export function AffectedFilesTab({
  report,
  repository,
  onExplainFinding,
  onGenerateTicket,
}: AffectedFilesTabProps) {
  const { entries: aiEntries, requestExplanation, retryExplanation } = useFindingExplanation(onExplainFinding)
  const { loadingKey: ticketLoadingKey, errorKey: ticketErrorKey, errorMessage: ticketError, triggerTicket } =
    useSecurityTicketAction(onGenerateTicket)
  const [searchQuery, setSearchQuery] = useState('')
  const [severityFilter, setSeverityFilter] = useState('ALL')
  const [categoryFilter, setCategoryFilter] = useState('ALL')
  const [typeFilter, setTypeFilter] = useState('ALL')
  const [sortBy, setSortBy] = useState<'SEVERITY' | 'COUNT'>('SEVERITY')
  const [collapsedFolders, setCollapsedFolders] = useState<Record<string, boolean>>({})
  const [selectedFilePath, setSelectedFilePath] = useState<string | null>(
    report.files[0]?.filePath ?? null,
  )

  const categories = useMemo(() => {
    const set = new Set<string>()
    for (const file of report.files) {
      for (const cat of file.categories) {
        set.add(cat)
      }
    }
    return Array.from(set).sort()
  }, [report.files])

  const filteredFiles = useMemo(() => {
    const query = searchQuery.trim().toLowerCase()
    const mapped: FileSecurityEntry[] = []

    for (const file of report.files) {
      if (query && !file.filePath.toLowerCase().includes(query)) {
        continue
      }
      const matchingFindings = file.findings.filter((f: FileFindingEntry) => {
        if (severityFilter !== 'ALL' && f.severity !== severityFilter) {
          return false
        }
        if (categoryFilter !== 'ALL' && f.category !== categoryFilter) {
          return false
        }
        if (typeFilter !== 'ALL' && f.findingType !== typeFilter) {
          return false
        }
        return true
      })
      if (matchingFindings.length === 0) {
        continue
      }
      let highest = 'UNKNOWN'
      for (const f of matchingFindings) {
        highest = highestSeverityOf(highest, f.severity)
      }
      mapped.push({
        ...file,
        findingCount: matchingFindings.length,
        highestSeverity: highest,
        findings: matchingFindings,
      })
    }

    mapped.sort((a, b) => {
      if (sortBy === 'COUNT') {
        if (b.findingCount !== a.findingCount) {
          return b.findingCount - a.findingCount
        }
        return severityRank(a.highestSeverity) - severityRank(b.highestSeverity)
      }
      const sevDiff = severityRank(a.highestSeverity) - severityRank(b.highestSeverity)
      if (sevDiff !== 0) {
        return sevDiff
      }
      if (b.findingCount !== a.findingCount) {
        return b.findingCount - a.findingCount
      }
      return a.filePath.localeCompare(b.filePath)
    })

    return mapped
  }, [categoryFilter, report.files, searchQuery, severityFilter, sortBy, typeFilter])

  useEffect(() => {
    if (filteredFiles.length === 0) {
      setSelectedFilePath(null)
    } else if (!selectedFilePath || !filteredFiles.some((f) => f.filePath === selectedFilePath)) {
      setSelectedFilePath(filteredFiles[0].filePath)
    }
  }, [filteredFiles, selectedFilePath])

  const treeNodes = useMemo(() => buildFileTree(filteredFiles, sortBy), [filteredFiles, sortBy])

  const selectedFile =
    filteredFiles.find((f) => f.filePath === selectedFilePath) ?? filteredFiles[0] ?? null

  function toggleFolder(folderPath: string) {
    setCollapsedFolders((prev) => ({ ...prev, [folderPath]: !prev[folderPath] }))
  }

  function renderTreeNodes(nodes: TreeNode[], depth = 0) {
    return (
      <ul className="file-tree-list" role={depth === 0 ? 'tree' : 'group'}>
        {nodes.map((node) => {
          if (node.isFolder) {
            const isCollapsed = Boolean(collapsedFolders[node.path])
            return (
              <li key={node.path} className="file-tree-item" role="treeitem" aria-expanded={!isCollapsed}>
                <button
                  type="button"
                  className="file-tree-folder-btn"
                  onClick={() => toggleFolder(node.path)}
                >
                  <span className="file-tree-caret" aria-hidden="true">
                    {isCollapsed ? '▸' : '▾'}
                  </span>
                  <span className="file-tree-name">{node.name}/</span>
                  <span className="file-tree-badges">
                    <span className={`badge ${severityBadgeClass(node.highestSeverity)}`}>
                      {formatSeverityLabel(node.highestSeverity)}
                    </span>
                    <span className="badge badge-muted">{node.findingCount}</span>
                  </span>
                </button>
                {!isCollapsed && node.children.length > 0 && renderTreeNodes(node.children, depth + 1)}
              </li>
            )
          }

          const isSelected = node.fileEntry?.filePath === selectedFile?.filePath
          return (
            <li key={node.path} className="file-tree-item" role="treeitem" aria-selected={isSelected}>
              <button
                type="button"
                className={`file-tree-file-btn ${isSelected ? 'file-tree-file-selected' : ''}`}
                onClick={() => setSelectedFilePath(node.fileEntry?.filePath ?? node.path)}
              >
                <span className="file-tree-name" title={node.path}>
                  {node.name}
                </span>
                <span className="file-tree-badges">
                  <span className={`badge ${severityBadgeClass(node.highestSeverity)}`}>
                    {formatSeverityLabel(node.highestSeverity)}
                  </span>
                  <span className="badge badge-muted">{node.findingCount}</span>
                </span>
              </button>
            </li>
          )
        })}
      </ul>
    )
  }

  return (
    <div className="affected-files-container" aria-label="Affected files report">
      <p className="subtitle">{report.note}</p>

      {report.files.length > 0 ? (
        <>
          <div className="dependency-filters">
            <label className="dependency-filter-field dependency-search-field">
              <span className="preview-label">Search File Paths</span>
              <input
                type="search"
                aria-label="Search affected file paths"
                placeholder="Search file paths..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </label>

            <label className="dependency-filter-field">
              <span className="preview-label">Severity</span>
              <select
                aria-label="Filter affected files by severity"
                value={severityFilter}
                onChange={(e) => setSeverityFilter(e.target.value)}
              >
                <option value="ALL">All severities</option>
                <option value="CRITICAL">Critical</option>
                <option value="HIGH">High</option>
                <option value="MEDIUM">Medium</option>
                <option value="LOW">Low</option>
                <option value="UNKNOWN">Unknown</option>
              </select>
            </label>

            <label className="dependency-filter-field">
              <span className="preview-label">Category</span>
              <select
                aria-label="Filter affected files by category"
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
              >
                <option value="ALL">All categories</option>
                {categories.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </label>

            <label className="dependency-filter-field">
              <span className="preview-label">Finding Type</span>
              <select
                aria-label="Filter affected files by finding type"
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value)}
              >
                <option value="ALL">All types</option>
                <option value="DEPENDENCY">Dependency manifests</option>
                <option value="SOURCE_CODE">Source code</option>
              </select>
            </label>

            <label className="dependency-filter-field">
              <span className="preview-label">Sort Files</span>
              <select
                aria-label="Sort affected files"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as 'SEVERITY' | 'COUNT')}
              >
                <option value="SEVERITY">Highest severity</option>
                <option value="COUNT">Finding count</option>
              </select>
            </label>
          </div>

          {filteredFiles.length > 0 && selectedFile ? (
            <div className="affected-files-split">
              <div className="evidence-group affected-files-tree-panel" aria-label="Repository file tree">
                <div className="evidence-header">
                  <strong>Affected Files ({filteredFiles.length})</strong>
                </div>
                {renderTreeNodes(treeNodes)}
              </div>

              <div className="evidence-group affected-files-detail-panel" aria-label="Selected file findings">
                <div className="draft-header">
                  <div className="affected-file-heading">
                    <code className="repo-name">{selectedFile.filePath}</code>
                    <p className="dependency-declared-note">
                      {selectedFile.findingCount} finding(s) · Highest severity:{' '}
                      <strong>{formatSeverityLabel(selectedFile.highestSeverity)}</strong>
                    </p>
                  </div>
                  {selectedFile.githubUrl && (
                    <a
                      href={selectedFile.githubUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="button-secondary button-compact link-button"
                    >
                      View on GitHub
                    </a>
                  )}
                </div>

                <ul className="priority-findings-list">
                  {selectedFile.findings.map((finding, idx) => {
                    const lineLabel =
                      finding.startLine !== null
                        ? finding.endLine && finding.endLine > finding.startLine
                          ? `Line ${finding.startLine}–${finding.endLine}`
                          : `Line ${finding.startLine}`
                        : null
                    const explainKey = `${selectedFile.filePath}:${finding.findingType}:${finding.id}:${finding.startLine ?? 0}:${finding.packageName ?? ''}:${idx}`
                    const explainState = aiEntries[explainKey]
                    const explainReq: ExplainSecurityFindingRequest = {
                      repository: repository ?? '',
                      commitSha: report.commitSha,
                      findingType: finding.findingType === 'DEPENDENCY' ? 'DEPENDENCY' : 'SOURCE_CODE',
                      findingId: finding.id,
                      filePath: selectedFile.filePath,
                      startLine: finding.startLine,
                      packageName: finding.packageName,
                    }

                    return (
                      <li
                        key={`${finding.findingType}:${finding.id}:${finding.startLine ?? 'na'}:${idx}`}
                        className="priority-finding-item"
                      >
                        <div className="priority-finding-header">
                          <div className="stack-pills">
                            <span className={`badge ${severityBadgeClass(finding.severity)}`}>
                              {formatSeverityLabel(finding.severity)}
                            </span>
                            <span
                              className={`badge ${
                                finding.findingType === 'DEPENDENCY' ? '' : 'badge-partial'
                              }`}
                            >
                              {finding.findingType === 'DEPENDENCY'
                                ? 'Dependency manifest'
                                : `Source code (${finding.confidence})`}
                            </span>
                            <code>{finding.id}</code>
                            {lineLabel && <span className="badge badge-muted">{lineLabel}</span>}
                          </div>
                          <div className="stack-pills">
                            {finding.githubLineUrl && finding.startLine !== null && (
                              <a
                                href={finding.githubLineUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="dependency-declared-note"
                              >
                                View line on GitHub
                              </a>
                            )}
                            {onExplainFinding && (
                              <button
                                type="button"
                                className="button-secondary button-compact"
                                onClick={() => void requestExplanation(explainKey, explainReq)}
                              >
                                {explainState?.open && explainState.data
                                  ? 'Hide AI explanation'
                                  : 'Explain with AI'}
                              </button>
                            )}
                            {onGenerateTicket && (
                              <button
                                type="button"
                                className="button-primary button-compact"
                                disabled={ticketLoadingKey !== null}
                                onClick={() => void triggerTicket(explainKey, explainReq)}
                              >
                                {ticketLoadingKey === explainKey ? 'Generating ticket…' : 'Generate Fix Ticket'}
                              </button>
                            )}
                          </div>
                        </div>

                        <p className="priority-finding-title">{finding.category}</p>
                        <p className="vuln-detail-description">{finding.description}</p>

                        <div className="priority-finding-evidence">
                          <div>
                            <strong>Sanitized evidence:</strong>{' '}
                            <code>{finding.sanitizedEvidence}</code>
                          </div>
                          <div>
                            <strong>Recommended remediation:</strong> {finding.remediation}
                          </div>
                          {finding.references.length > 0 && (
                            <div>
                              <strong>Advisory links:</strong>
                              <ul className="evidence-paths">
                                {finding.references.map((url) => (
                                  <li key={url}>
                                    <a href={url} target="_blank" rel="noopener noreferrer">
                                      {url}
                                    </a>
                                  </li>
                                ))}
                              </ul>
                            </div>
                          )}
                        </div>

                        {explainState?.open && (
                          <SecurityExplanationPanel
                            loading={explainState.loading}
                            error={explainState.error}
                            explanation={explainState.data}
                            onRetry={() => void retryExplanation(explainKey, explainReq)}
                          />
                        )}
                        {ticketErrorKey === explainKey && ticketError && (
                          <div className="error-banner" role="alert">
                            <div>
                              <strong>Could not generate fix ticket</strong>
                              <p>{ticketError}</p>
                            </div>
                            <button
                              type="button"
                              className="button-retry"
                              onClick={() => void triggerTicket(explainKey, explainReq)}
                            >
                              Retry
                            </button>
                          </div>
                        )}
                      </li>
                    )
                  })}
                </ul>
              </div>
            </div>
          ) : (
            <p className="empty-questions">
              No affected files match the current search or filters.
            </p>
          )}
        </>
      ) : (
        <p className="empty-questions">No affected files with security findings detected.</p>
      )}
    </div>
  )
}
