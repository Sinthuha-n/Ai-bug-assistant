import { useState } from 'react'
import type { ExplainSecurityFindingResponse } from '../types'

interface SecurityExplanationPanelProps {
  loading: boolean
  error: string | null
  explanation: ExplainSecurityFindingResponse | null
  onRetry: () => void
}

export function SecurityExplanationPanel({
  loading,
  error,
  explanation,
  onRetry,
}: SecurityExplanationPanelProps) {
  const [copiedCode, setCopiedCode] = useState(false)

  if (loading) {
    return (
      <div className="ai-explain-panel" role="status" aria-live="polite">
        <p className="subtitle">Generating AI explanation and remediation guidance…</p>
      </div>
    )
  }

  if (error) {
    return (
      <div className="error-banner" role="alert">
        <div>
          <strong>Could not generate AI explanation</strong>
          <p>{error}</p>
        </div>
        <button type="button" className="button-retry" onClick={onRetry}>
          Retry
        </button>
      </div>
    )
  }

  if (!explanation) {
    return null
  }

  async function handleCopyCode() {
    if (!explanation?.suggestedCorrection) {
      return
    }
    try {
      await navigator.clipboard.writeText(explanation.suggestedCorrection)
      setCopiedCode(true)
      window.setTimeout(() => setCopiedCode(false), 1800)
    } catch {
      setCopiedCode(false)
    }
  }

  return (
    <div className="ai-explain-panel" aria-label="AI security explanation">
      <div className="draft-header">
        <div className="stack-pills">
          <span className="badge">
            {explanation.aiGenerated ? 'AI-generated guidance' : 'Sample AI explanation'}
          </span>
          {explanation.cached && <span className="badge badge-muted">Cached</span>}
          <span className="badge badge-muted">
            Scanner severity: {explanation.severity}
          </span>
        </div>
      </div>

      <div className="ai-explain-evidence-box">
        <strong>Scanner Evidence ({explanation.findingId}):</strong>{' '}
        <code>{explanation.sanitizedEvidence || 'No snippet evidence'}</code>
        {explanation.verifiedFixedVersions.length > 0 && (
          <div className="dependency-declared-note">
            Verified fixed versions (OSV):{' '}
            <code>{explanation.verifiedFixedVersions.join(', ')}</code>
          </div>
        )}
      </div>

      <div className="ai-explain-sections">
        <div>
          <h4>What is the problem?</h4>
          <p>{explanation.simpleExplanation}</p>
          <p className="dependency-declared-note">
            <strong>Why it was detected:</strong> {explanation.detectionReason}
          </p>
        </div>

        <div>
          <h4>Why does it matter?</h4>
          <p>{explanation.securityImpact}</p>
        </div>

        <div>
          <h4>How can I fix it?</h4>
          {explanation.remediationSteps.length > 0 && (
            <ol className="ai-explain-list">
              {explanation.remediationSteps.map((step, idx) => (
                <li key={idx}>{step}</li>
              ))}
            </ol>
          )}
          {explanation.suggestedCorrection && (
            <div className="ai-code-block-wrap">
              <div className="ai-code-block-header">
                <span className="preview-label">Suggested correction</span>
                <button
                  type="button"
                  className="button-secondary button-compact"
                  onClick={() => void handleCopyCode()}
                >
                  {copiedCode ? 'Copied' : 'Copy'}
                </button>
              </div>
              <pre className="ai-code-block">
                <code>{explanation.suggestedCorrection}</code>
              </pre>
            </div>
          )}
        </div>

        <div>
          <h4>How can I verify the fix?</h4>
          {explanation.verificationChecklist.length > 0 && (
            <ul className="ai-explain-list">
              {explanation.verificationChecklist.map((item, idx) => (
                <li key={idx}>{item}</li>
              ))}
            </ul>
          )}
          {explanation.limitationsAndQuestions.length > 0 && (
            <div className="ai-limitations-box">
              <strong>Limitations & open questions:</strong>
              <ul className="ai-explain-list">
                {explanation.limitationsAndQuestions.map((note, idx) => (
                  <li key={idx}>{note}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
