import { useMemo, useState } from 'react'
import {
  buildClientMarkdownReport,
  buildOfflineSamplePdfBlob,
  type ReportFormat,
  type ReportType,
} from '../reportExport'
import type { RepositoryInspectResponse, SecurityCompareResponse } from '../types'

interface ExportReportDialogProps {
  snapshot: RepositoryInspectResponse
  isSample: boolean
  comparison: SecurityCompareResponse | null
  onClose: () => void
  onDownloadLive?: (reportType: ReportType, format: ReportFormat) => Promise<void>
}

export function ExportReportDialog({
  snapshot,
  isSample,
  comparison,
  onClose,
  onDownloadLive,
}: ExportReportDialogProps) {
  const [reportType, setReportType] = useState<ReportType>('COMPLETE')
  const [format, setFormat] = useState<ReportFormat>('PDF')
  const [isDownloading, setIsDownloading] = useState(false)
  const [statusMessage, setStatusMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const previewMarkdown = useMemo(
    () => buildClientMarkdownReport(snapshot, reportType, isSample, comparison),
    [comparison, isSample, reportType, snapshot],
  )

  function triggerBlobDownload(blob: Blob, filename: string) {
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = filename
    document.body.appendChild(link)
    link.click()
    link.remove()
    URL.revokeObjectURL(url)
  }

  async function handleDownload() {
    if (isDownloading) {
      return
    }
    setIsDownloading(true)
    setError(null)
    setStatusMessage(null)

    const safeRepo = snapshot.repository.replace(/\//g, '-')
    const ext = format === 'PDF' ? 'pdf' : 'md'
    const filename = `${safeRepo}-${snapshot.shortSha}-${reportType.toLowerCase()}.${ext}`

    try {
      if (isSample || !onDownloadLive) {
        const blob =
          format === 'PDF'
            ? buildOfflineSamplePdfBlob(previewMarkdown)
            : new Blob([previewMarkdown], { type: 'text/markdown;charset=utf-8' })
        triggerBlobDownload(blob, filename)
        setStatusMessage(`Downloaded ${filename}`)
      } else {
        await onDownloadLive(reportType, format)
        setStatusMessage(`Downloaded ${filename}`)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not export report. Please try again.')
    } finally {
      setIsDownloading(false)
    }
  }

  return (
    <div className="export-dialog-backdrop" role="presentation">
      <div
        className="export-dialog card"
        role="dialog"
        aria-modal="true"
        aria-label="Export report"
      >
        <div className="draft-header">
          <div>
            <h2>Export Analysis Report</h2>
            <p className="subtitle">
              {snapshot.repository} · Commit <code>{snapshot.shortSha}</code>
            </p>
          </div>
          <button type="button" className="button-secondary button-compact" onClick={onClose}>
            Close
          </button>
        </div>

        <div className="dependency-filters">
          <label className="dependency-filter-field">
            <span className="preview-label">Report Type</span>
            <select
              aria-label="Report type"
              value={reportType}
              onChange={(e) => setReportType(e.target.value as ReportType)}
            >
              <option value="COMPLETE">Complete Analysis Report</option>
              <option value="SECURITY">Security Report</option>
              <option value="COMPLEXITY">Complexity Report</option>
              {comparison && <option value="COMPARISON">Comparison Report</option>}
            </select>
          </label>

          <label className="dependency-filter-field">
            <span className="preview-label">Format</span>
            <select
              aria-label="Export format"
              value={format}
              onChange={(e) => setFormat(e.target.value as ReportFormat)}
            >
              <option value="PDF">PDF (.pdf)</option>
              <option value="MARKDOWN">Markdown (.md)</option>
            </select>
          </label>
        </div>

        <div className="export-preview-wrap">
          <span className="preview-label">Report Preview</span>
          <pre className="export-preview-box">{previewMarkdown}</pre>
        </div>

        {error && (
          <div className="error-banner" role="alert">
            <div>
              <strong>Export failed</strong>
              <p>{error}</p>
            </div>
            <button
              type="button"
              className="button-retry"
              onClick={() => void handleDownload()}
            >
              Retry
            </button>
          </div>
        )}

        {statusMessage && (
          <p className="demo-note" role="status">
            {statusMessage}
          </p>
        )}

        <div className="actions">
          <button
            type="button"
            className="button-primary"
            disabled={isDownloading}
            onClick={() => void handleDownload()}
          >
            {isDownloading ? 'Exporting…' : `Download ${format === 'PDF' ? 'PDF' : 'Markdown'}`}
          </button>
          <button type="button" className="button-secondary" onClick={onClose}>
            Cancel
          </button>
        </div>
      </div>
    </div>
  )
}
