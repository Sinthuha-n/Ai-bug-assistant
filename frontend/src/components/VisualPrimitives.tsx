import { useEffect, useRef, useState, type ReactNode } from 'react'

export function DevToolkitLogo() {
  return (
    <svg
      className="brand-svg"
      width="28"
      height="28"
      viewBox="0 0 28 28"
      fill="none"
      aria-hidden="true"
    >
      <rect width="28" height="28" rx="8" fill="#5B21B6" />
      <path
        d="M10.5 9.5L6.5 14L10.5 18.5"
        stroke="#FFFFFF"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M17.5 9.5L21.5 14L17.5 18.5"
        stroke="#DDD6FE"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M15.2 8.2L12.8 19.8"
        stroke="#A7F3D0"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  )
}

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return true
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

export function AnimatedNumber({
  value,
  decimals = 0,
  suffix = '',
}: {
  value: number
  decimals?: number
  suffix?: string
}) {
  const [display, setDisplay] = useState(value)

  useEffect(() => {
    if (prefersReducedMotion() || typeof requestAnimationFrame !== 'function') {
      setDisplay(value)
      return
    }
    let frameId = 0
    const duration = 520
    const startTime = performance.now()
    const startVal = 0

    const step = (now: number) => {
      const elapsed = now - startTime
      const progress = Math.min(1, elapsed / duration)
      const eased = 1 - Math.pow(1 - progress, 3)
      setDisplay(startVal + (value - startVal) * eased)
      if (progress < 1) {
        frameId = requestAnimationFrame(step)
      }
    }

    frameId = requestAnimationFrame(step)
    return () => cancelAnimationFrame(frameId)
  }, [value])

  const formatted = decimals > 0 ? display.toFixed(decimals) : Math.round(display).toString()
  return (
    <span className="mono">
      {formatted}
      {suffix}
    </span>
  )
}

export function CircularScoreRing({
  score,
  max = 100,
  size = 112,
  strokeWidth = 9,
  tone = 'violet',
  label,
  sublabel,
}: {
  score: number | null
  max?: number
  size?: number
  strokeWidth?: number
  tone?: 'violet' | 'critical' | 'high' | 'medium' | 'low' | 'mint'
  label: string
  sublabel?: string
}) {
  const radius = (size - strokeWidth) / 2
  const circumference = 2 * Math.PI * radius
  const clamped = score === null ? 0 : Math.max(0, Math.min(max, score))
  const ratio = max > 0 ? clamped / max : 0
  const dashOffset = circumference * (1 - ratio)

  return (
    <div className={`score-ring score-ring-${tone}`} style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        <circle
          className="score-ring-track"
          cx={size / 2}
          cy={size / 2}
          r={radius}
          strokeWidth={strokeWidth}
        />
        <circle
          className="score-ring-fill"
          cx={size / 2}
          cy={size / 2}
          r={radius}
          strokeWidth={strokeWidth}
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </svg>
      <div className="score-ring-center">
        <strong className="score-ring-value mono">
          {score === null ? '—' : Math.round(score)}
        </strong>
        <span className="score-ring-label">{sublabel ?? label}</span>
      </div>
    </div>
  )
}

export function ScrollReveal({
  children,
  className = '',
}: {
  children: ReactNode
  className?: string
}) {
  const ref = useRef<HTMLDivElement | null>(null)
  const [visible, setVisible] = useState(() => {
    if (typeof IntersectionObserver === 'undefined' || prefersReducedMotion()) {
      return true
    }
    return false
  })

  useEffect(() => {
    if (visible || typeof IntersectionObserver === 'undefined') {
      return
    }
    const node = ref.current
    if (!node) {
      setVisible(true)
      return
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisible(true)
          observer.disconnect()
        }
      },
      { threshold: 0.08 },
    )
    observer.observe(node)
    return () => observer.disconnect()
  }, [visible])

  return (
    <div ref={ref} className={`scroll-reveal ${visible ? 'scroll-reveal-visible' : ''} ${className}`}>
      {children}
    </div>
  )
}

export function AnalysisSkeleton({
  title = 'Analyzing repository snapshot…',
  repoUrl,
}: {
  title?: string
  repoUrl?: string
}) {
  return (
    <section className="card skeleton-card" aria-label="Analyzing repository" aria-busy="true">
      <div className="skeleton-header">
        <div>
          <h1>{title}</h1>
          <p className="subtitle">
            {repoUrl
              ? `Inspecting ${repoUrl} — fetching commit tree, complexity metrics, dependencies, and security checks.`
              : 'Fetching commit tree, computing complexity metrics, scanning dependencies, and running static security checks.'}
          </p>
        </div>
        <span className="badge badge-violet">In progress</span>
      </div>

      <div className="progress-track" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-label="Analysis progress">
        <div className="progress-indeterminate" />
      </div>

      <div className="skeleton-steps">
        <span className="skeleton-step skeleton-step-active">1. Snapshot &amp; file tree</span>
        <span className="skeleton-step">2. Complexity &amp; AST metrics</span>
        <span className="skeleton-step">3. Dependencies &amp; OSV scan</span>
        <span className="skeleton-step">4. Static security rules</span>
      </div>

      <div className="skeleton-grid">
        <div className="skeleton-box skeleton-tall" />
        <div className="skeleton-box skeleton-tall" />
        <div className="skeleton-box skeleton-tall" />
      </div>
    </section>
  )
}
