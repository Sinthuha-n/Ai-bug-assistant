import type { FormEvent, MouseEvent } from 'react'
import type { ToolkitRoute } from '../router'
import {
  SAMPLE_ANALYSIS,
  SAMPLE_CODE_ANALYSIS,
  SAMPLE_SECURITY_DASHBOARD,
  SAMPLE_VULNERABILITIES,
} from '../sampleAnalysis'
import { SAMPLE_COMPARISON_SNAPSHOTS } from '../sampleComparison'
import { SAMPLE_DRAFT, SAMPLE_REPORT_TEXT } from '../sampleDraft'
import {
  CircularScoreRing,
  DevToolkitLogo,
  ScrollReveal,
} from './VisualPrimitives'

const GITHUB_REPO_URL_PATTERN =
  /^https?:\/\/(?:www\.)?github\.com\/[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?\/[A-Za-z0-9._-]+?(?:\.git)?\/?$/i

const PREVIEW_BAR_ACCENTS = ['lavender', 'mint', 'blue'] as const

export function isValidGitHubRepoUrl(value: string): boolean {
  const trimmed = value.trim()
  if (!trimmed || trimmed.includes('?') || trimmed.includes('#')) {
    return false
  }
  return GITHUB_REPO_URL_PATTERN.test(trimmed)
}

interface HomePageProps {
  repoUrl: string
  onRepoUrlChange: (value: string) => void
  onAnalyze: () => void
  onTrySample: () => void
  onNavigate: (route: ToolkitRoute) => void
  isDemoMode: boolean
  isInspecting: boolean
  inspectError: string | null
}

export function HomePage({
  repoUrl,
  onRepoUrlChange,
  onAnalyze,
  onTrySample,
  onNavigate,
  isDemoMode,
  isInspecting,
  inspectError,
}: HomePageProps) {
  const canAnalyze = !isDemoMode && isValidGitHubRepoUrl(repoUrl) && !isInspecting
  const previewCategories = SAMPLE_ANALYSIS.categories.slice(0, 3)
  const sampleEvidencePath =
    SAMPLE_ANALYSIS.categories[0]?.evidence[0]?.paths[0] ?? 'backend/pom.xml'

  const baselineSnapshot = SAMPLE_COMPARISON_SNAPSHOTS[0]
  const targetSnapshot = SAMPLE_COMPARISON_SNAPSHOTS[1]

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (canAnalyze) {
      onAnalyze()
    }
  }

  function handleScrollToAnalyzer(event: MouseEvent<HTMLAnchorElement>) {
    event.preventDefault()
    const section = document.getElementById('analyzer-section')
    if (section && typeof section.scrollIntoView === 'function') {
      section.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }
    const input = document.getElementById('repo-url')
    if (input instanceof HTMLInputElement) {
      input.focus({ preventScroll: true })
    }
  }

  return (
    <div className="landing-page page-enter">
      <section className="landing-band landing-band-hero" aria-label="Product overview">
        <div className="landing-container hero-split">
          <div className="hero-copy">
            <span className="hero-pill">
              <span className="hero-pill-dot" aria-hidden="true" />
              Developer Toolkit · Complexity, Security &amp; AI Triage
            </span>
            <h1 className="hero-headline">
              Understand every repository before you ship.
            </h1>
            <p className="hero-lead">
              Inspect public GitHub snapshots with explainable complexity scoring, OSV vulnerability scanning, static security rules, side-by-side comparisons, and AI-assisted fix tickets.
            </p>

            <div className="hero-actions">
              <a
                href="#analyzer-section"
                className="button-primary link-button"
                onClick={handleScrollToAnalyzer}
              >
                Analyze a repository
              </a>
              <button
                type="button"
                className="button-secondary"
                onClick={onTrySample}
                disabled={isInspecting}
              >
                Try sample analysis
              </button>
              <button
                type="button"
                className="button-ghost"
                onClick={() => onNavigate('/security')}
              >
                Explore Security
              </button>
            </div>
          </div>

          <aside className="hero-visual-card" aria-label="Sample analysis preview">
            <div className="home-preview-header">
              <span className="home-preview-kicker">Interactive Sample Snapshot</span>
              <span className="badge badge-violet">{SAMPLE_ANALYSIS.difficultyBand}</span>
            </div>

            <div className="hero-score-split">
              <CircularScoreRing
                score={SAMPLE_ANALYSIS.overallScore}
                size={98}
                tone="violet"
                label="Complexity"
                sublabel="/ 100"
              />
              <div>
                <p className="hero-repo-name mono">{SAMPLE_ANALYSIS.repository}</p>
                <p className="hint">
                  Risk score <strong className="mono">{SAMPLE_SECURITY_DASHBOARD.dependencyRiskScore}</strong>/100 ·{' '}
                  <span className="mono">{SAMPLE_VULNERABILITIES.findings.length}</span> advisories
                </p>
                <div className="hero-mini-actions">
                  <button
                    type="button"
                    className="button-secondary button-sm"
                    onClick={onTrySample}
                  >
                    Open in Analyzer
                  </button>
                  <button
                    type="button"
                    className="button-secondary button-sm"
                    onClick={() => onNavigate('/security')}
                  >
                    Open Security
                  </button>
                </div>
              </div>
            </div>

            <div className="home-preview-bars">
              {previewCategories.map((category, index) => (
                <div key={category.id} className="home-preview-bar-row">
                  <div className="home-preview-bar-meta">
                    <span>{category.name}</span>
                    <span className="mono">{category.score ?? 0}/100</span>
                  </div>
                  <div className="home-preview-bar-track">
                    <div
                      className={`home-preview-bar-fill home-preview-bar-${PREVIEW_BAR_ACCENTS[index]}`}
                      style={{ width: `${category.score ?? 0}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </aside>
        </div>
      </section>

      <section
        id="analyzer-section"
        className="landing-band landing-band-lavender"
        aria-label="Complexity Analyzer"
      >
        <ScrollReveal className="landing-container feature-split">
          <div className="feature-copy">
            <p className="hero-eyebrow">01 · Complexity Analyzer</p>
            <h2>Inspect a public GitHub repository snapshot</h2>
            <p className="subtitle">
              Fetch commit-pinned file trees, AST/lexer metrics, dependency inventories, and file-level evidence without ever executing repository code.
            </p>

            <form onSubmit={handleSubmit} className="stack home-form">
              <label htmlFor="repo-url" className="label">
                GitHub repository URL
              </label>
              <div className="home-input-row">
                <input
                  id="repo-url"
                  type="url"
                  className="input mono"
                  value={repoUrl}
                  onChange={(e) => onRepoUrlChange(e.target.value)}
                  placeholder="https://github.com/owner/repository"
                  disabled={isDemoMode || isInspecting}
                />
                <button type="submit" className="button-primary" disabled={!canAnalyze}>
                  {isInspecting ? 'Analyzing...' : 'Analyze'}
                </button>
              </div>
              {isDemoMode ? (
                <p className="hint">
                  Live GitHub inspection is disabled in offline demo mode. Use{' '}
                  <strong>Try sample</strong> to explore the full sample snapshot.
                </p>
              ) : (
                <p className="hint">
                  Supports public root GitHub URLs (for example{' '}
                  <code className="mono">https://github.com/spring-projects/spring-petclinic</code>).
                </p>
              )}
            </form>

            {inspectError && (
              <div className="error-banner" role="alert">
                {inspectError}
              </div>
            )}
          </div>

          <div className="feature-preview-card">
            <div className="home-preview-header">
              <span className="home-preview-kicker">Code &amp; Evidence Preview</span>
              <span className="badge badge-violet">v1.0.0</span>
            </div>
            <p className="hint">
              Top hotspot:{' '}
              <strong className="mono">{SAMPLE_CODE_ANALYSIS.topFunctions[0]?.name ?? 'analyzeSnapshot'}</strong>{' '}
              (complexity <strong className="mono">{SAMPLE_CODE_ANALYSIS.topFunctions[0]?.complexity ?? 11}</strong>)
            </p>
            <div className="home-evidence-chip mono">{sampleEvidencePath}</div>
            <div className="feature-cta-row">
              <button type="button" className="button-secondary" onClick={onTrySample}>
                Explore Complexity Analyzer →
              </button>
            </div>
          </div>
        </ScrollReveal>
      </section>

      <section
        className="landing-band landing-band-mint"
        aria-label="Security Analyzer"
      >
        <ScrollReveal className="landing-container feature-split feature-split-reverse">
          <div className="feature-preview-card">
            <div className="home-preview-header">
              <span className="home-preview-kicker">Security Posture Preview</span>
              <span className="badge badge-sev-high">
                {SAMPLE_SECURITY_DASHBOARD.riskLevel} RISK
              </span>
            </div>
            <div className="security-mini-metrics">
              <div>
                <span className="hint">Risk Score</span>
                <strong className="mono security-mini-num">
                  {SAMPLE_SECURITY_DASHBOARD.dependencyRiskScore}/100
                </strong>
              </div>
              <div>
                <span className="hint">Vulnerable Deps</span>
                <strong className="mono security-mini-num">
                  {SAMPLE_SECURITY_DASHBOARD.vulnerableDependencyPercent}%
                </strong>
              </div>
              <div>
                <span className="hint">Critical / High</span>
                <strong className="mono security-mini-num">
                  {(SAMPLE_SECURITY_DASHBOARD.combinedSeverityCounts.CRITICAL ?? 0) +
                    (SAMPLE_SECURITY_DASHBOARD.combinedSeverityCounts.HIGH ?? 0)}
                </strong>
              </div>
            </div>
            <div className="severity-pill-row">
              <span className="badge badge-sev-critical">
                Critical {SAMPLE_SECURITY_DASHBOARD.combinedSeverityCounts.CRITICAL ?? 0}
              </span>
              <span className="badge badge-sev-high">
                High {SAMPLE_SECURITY_DASHBOARD.combinedSeverityCounts.HIGH ?? 0}
              </span>
              <span className="badge badge-sev-medium">
                Medium {SAMPLE_SECURITY_DASHBOARD.combinedSeverityCounts.MEDIUM ?? 0}
              </span>
            </div>
          </div>

          <div className="feature-copy">
            <p className="hero-eyebrow">02 · Security Analyzer</p>
            <h2>Dedicated vulnerability &amp; static code security workspace</h2>
            <p className="subtitle">
              Separate confirmed OSV dependency advisories from heuristic static code findings, browse affected files with exact line ranges, explain findings with AI, and generate fix tickets.
            </p>
            <div className="feature-cta-row">
              <button
                type="button"
                className="button-primary"
                onClick={() => onNavigate('/security')}
              >
                Open Security Page
              </button>
            </div>
          </div>
        </ScrollReveal>
      </section>

      <section
        className="landing-band landing-band-blue"
        aria-label="Compare repositories"
      >
        <ScrollReveal className="landing-container feature-split">
          <div className="feature-copy">
            <p className="hero-eyebrow">03 · Snapshot Compare</p>
            <h2>Compare complexity and security trends side by side</h2>
            <p className="subtitle">
              Track deltas across repositories or commit snapshots of the same repo. See new, resolved, and unchanged findings with coverage transparency.
            </p>
            <div className="feature-cta-row">
              <button
                type="button"
                className="button-primary"
                onClick={() => onNavigate('/compare')}
              >
                Open Compare
              </button>
            </div>
          </div>

          <div className="feature-preview-card">
            <div className="home-preview-header">
              <span className="home-preview-kicker">Sample Comparison</span>
              <span className="badge badge-blue">2 snapshots</span>
            </div>
            <div className="compare-mini-grid">
              <div className="compare-mini-box">
                <span className="hint">Baseline</span>
                <strong className="mono">{baselineSnapshot.repository}</strong>
                <span className="mono">
                  {baselineSnapshot.complexity?.overallScore ?? 'N/A'}/100 · {baselineSnapshot.complexity?.difficultyBand ?? 'Provisional'}
                </span>
              </div>
              <div className="compare-mini-box">
                <span className="hint">Target</span>
                <strong className="mono">{targetSnapshot.repository}</strong>
                <span className="mono">
                  {targetSnapshot.complexity?.overallScore ?? 'N/A'}/100 · {targetSnapshot.complexity?.difficultyBand ?? 'Provisional'}
                </span>
              </div>
            </div>
          </div>
        </ScrollReveal>
      </section>

      <section
        className="landing-band"
        aria-label="AI Bug Assistant and Reports"
      >
        <ScrollReveal className="landing-container feature-split feature-split-reverse">
          <div className="feature-preview-card">
            <div className="home-preview-header">
              <span className="home-preview-kicker">AI Bug Assistant Sample</span>
              <span className="badge badge-violet">Structured JSON → Markdown</span>
            </div>
            <p className="hint">
              Input: <span className="mono">"{SAMPLE_REPORT_TEXT.slice(0, 74)}…"</span>
            </p>
            <p className="draft-preview-title">
              <strong>{SAMPLE_DRAFT.title}</strong>
            </p>
            <p className="hint">{SAMPLE_DRAFT.actualBehaviour}</p>
          </div>

          <div className="feature-copy">
            <p className="hero-eyebrow">04 · Bug Assistant &amp; Reports</p>
            <h2>Turn findings and rough notes into actionable tickets &amp; reports</h2>
            <p className="subtitle">
              Convert mixed Tamil-English bug reports or detected security vulnerabilities into structured, editable tickets, publish to GitHub, or export PDF and Markdown reports.
            </p>
            <div className="feature-cta-row">
              <button
                type="button"
                className="button-primary"
                onClick={() => onNavigate('/bug-assistant')}
              >
                Open Bug Assistant
              </button>
              <button
                type="button"
                className="button-secondary"
                onClick={() => onNavigate('/reports')}
              >
                Open Reports
              </button>
            </div>
          </div>
        </ScrollReveal>
      </section>

      <footer className="site-footer">
        <div className="landing-container footer-inner">
          <div className="footer-brand-col">
            <div className="brand">
              <DevToolkitLogo />
              <span>Dev Toolkit</span>
            </div>
            <p className="hint">
              Static repository complexity, dependency &amp; source security analysis, and AI-assisted bug triage.
            </p>
          </div>

          <nav className="footer-links" aria-label="Footer navigation">
            <a href="/" onClick={(e) => { e.preventDefault(); onNavigate('/') }}>Home</a>
            <a href="/analyzer" onClick={(e) => { e.preventDefault(); onNavigate('/analyzer') }}>Analyzer</a>
            <a href="/security" onClick={(e) => { e.preventDefault(); onNavigate('/security') }}>Security</a>
            <a href="/compare" onClick={(e) => { e.preventDefault(); onNavigate('/compare') }}>Compare</a>
            <a href="/bug-assistant" onClick={(e) => { e.preventDefault(); onNavigate('/bug-assistant') }}>Bug Assistant</a>
            <a href="/reports" onClick={(e) => { e.preventDefault(); onNavigate('/reports') }}>Reports</a>
            <a href="https://github.com/Sinthuha-n/Ai-bug-assistant" target="_blank" rel="noreferrer">GitHub Repo</a>
          </nav>
        </div>
      </footer>
    </div>
  )
}
