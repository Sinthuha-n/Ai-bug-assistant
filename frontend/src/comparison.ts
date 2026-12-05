import type {
  ComplexityCategoryScore,
  ComplexityScoreResult,
  RepositoryInspectResponse,
  SecurityCompareResponse,
  SecurityComparisonFinding,
  SecurityRiskTrendPoint,
} from './types'

export function formatPointDelta(targetScore: number, baselineScore: number): string {
  const diff = targetScore - baselineScore
  if (diff > 0) {
    return `+${diff} points`
  }
  if (diff < 0) {
    return `${diff} points`
  }
  return '0 points'
}

export function getMeasuredCategoryIds(complexity: ComplexityScoreResult | null | undefined): string[] {
  if (!complexity) {
    return []
  }
  return complexity.categories
    .filter((cat) => cat.status === 'MEASURED' && cat.score !== null)
    .map((cat) => cat.id)
    .sort()
}

export interface ComparabilityResult {
  comparable: boolean;
  deltaText: string | null;
  reason: string | null;
}

export function compareOverallScores(
  target: ComplexityScoreResult | null | undefined,
  baseline: ComplexityScoreResult | null | undefined,
): ComparabilityResult {
  if (!target || !baseline || target.overallScore === null || baseline.overallScore === null) {
    return {
      comparable: false,
      deltaText: null,
      reason: 'Not directly comparable: overall score is unavailable for one or both snapshots.',
    }
  }

  if (target.scoringVersion !== baseline.scoringVersion) {
    return {
      comparable: false,
      deltaText: null,
      reason: `Not directly comparable: scoring versions differ (${target.scoringVersion} vs ${baseline.scoringVersion}).`,
    }
  }

  const targetCats = getMeasuredCategoryIds(target)
  const baselineCats = getMeasuredCategoryIds(baseline)
  const sameCategories =
    targetCats.length === baselineCats.length &&
    targetCats.every((id, index) => id === baselineCats[index])

  if (!sameCategories) {
    return {
      comparable: false,
      deltaText: null,
      reason: 'Not directly comparable: measured categories differ between snapshots.',
    }
  }

  return {
    comparable: true,
    deltaText: formatPointDelta(target.overallScore, baseline.overallScore),
    reason: null,
  }
}

export function compareCategoryScore(
  targetCategory: ComplexityCategoryScore | undefined,
  baselineCategory: ComplexityCategoryScore | undefined,
): string | null {
  if (
    !targetCategory ||
    !baselineCategory ||
    targetCategory.status !== 'MEASURED' ||
    baselineCategory.status !== 'MEASURED' ||
    targetCategory.score === null ||
    baselineCategory.score === null
  ) {
    return null
  }
  return formatPointDelta(targetCategory.score, baselineCategory.score)
}

const SEVERITIES = ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW', 'UNKNOWN'] as const

function severityRank(sev: string): number {
  switch (sev.toUpperCase()) {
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

export function compareSecuritySnapshots(
  baseline: RepositoryInspectResponse,
  target: RepositoryInspectResponse,
  extraSnapshots: RepositoryInspectResponse[] = [],
): SecurityCompareResponse {
  const sameRepository =
    baseline.repository.toLowerCase() === target.repository.toLowerCase()
  const baseDash = baseline.securityDashboard ?? null
  const targetDash = target.securityDashboard ?? null

  const baseScore = baseDash?.dependencyRiskScore ?? null
  const targetScore = targetDash?.dependencyRiskScore ?? null
  const baseVulnPct = baseDash?.vulnerableDependencyPercent ?? null
  const targetVulnPct = targetDash?.vulnerableDependencyPercent ?? null

  let scoresComparable = true
  let scoreComparisonNote = `Comparable snapshots using scoring version ${targetDash?.scoringVersion ?? 'sec-v1.0.0'}.`
  if (!baseDash || !targetDash || baseScore === null || targetScore === null) {
    scoresComparable = false
    scoreComparisonNote =
      'Not directly comparable: dependency risk score is unavailable for one or both snapshots.'
  } else if (baseDash.scoringVersion !== targetDash.scoringVersion) {
    scoresComparable = false
    scoreComparisonNote = `Not directly comparable: scoring versions differ (${baseDash.scoringVersion} vs ${targetDash.scoringVersion}).`
  } else if (baseDash.provisional !== targetDash.provisional) {
    scoresComparable = false
    scoreComparisonNote =
      'Not directly comparable: scan coverage compatibility differs (one snapshot is provisional while the other is complete).'
  } else if (baseDash.provisional && targetDash.provisional) {
    scoreComparisonNote =
      'Provisional comparison: both snapshots have partial dependency scan coverage.'
  }

  const riskScoreDelta =
    scoresComparable && baseScore !== null && targetScore !== null
      ? targetScore - baseScore
      : null
  const vulnerablePercentDelta =
    scoresComparable && baseVulnPct !== null && targetVulnPct !== null
      ? Math.round((targetVulnPct - baseVulnPct) * 10) / 10
      : null

  const baselineSeverityCounts: Record<string, number> = {}
  const targetSeverityCounts: Record<string, number> = {}
  const severityDeltas: Record<string, number> = {}
  for (const sev of SEVERITIES) {
    const b = baseDash?.combinedSeverityCounts?.[sev] ?? 0
    const t = targetDash?.combinedSeverityCounts?.[sev] ?? 0
    baselineSeverityCounts[sev] = b
    targetSeverityCounts[sev] = t
    severityDeltas[sev] = t - b
  }

  const findings: SecurityComparisonFinding[] = []

  const baseVulns = (baseline.vulnerabilities?.findings ?? []).flatMap((adv) =>
    adv.affectedPackages.map((pkg) => ({ adv, pkg })),
  )
  const targetVulns = (target.vulnerabilities?.findings ?? []).flatMap((adv) =>
    adv.affectedPackages.map((pkg) => ({ adv, pkg })),
  )

  const matchedBaseDep = new Set<number>()
  const matchedTargetDep = new Set<number>()

  targetVulns.forEach((tItem, tIdx) => {
    for (let bIdx = 0; bIdx < baseVulns.length; bIdx++) {
      if (matchedBaseDep.has(bIdx)) continue
      const bItem = baseVulns[bIdx]
      if (
        bItem.pkg.ecosystem.toLowerCase() === tItem.pkg.ecosystem.toLowerCase() &&
        bItem.pkg.name.toLowerCase() === tItem.pkg.name.toLowerCase()
      ) {
        const bIds = new Set([bItem.adv.advisoryId, ...bItem.adv.aliases])
        const matches =
          bIds.has(tItem.adv.advisoryId) ||
          tItem.adv.aliases.some((alias) => bIds.has(alias))
        if (matches) {
          matchedBaseDep.add(bIdx)
          matchedTargetDep.add(tIdx)
          findings.push({
            id: tItem.adv.advisoryId,
            findingType: 'DEPENDENCY',
            category: 'Dependency Vulnerability',
            severity: tItem.adv.severity,
            confidence: 'CONFIRMED',
            status: sameRepository ? 'UNCHANGED' : 'SHARED',
            attribution: 'NONE',
            title: tItem.adv.summary,
            packageName: tItem.pkg.name,
            previousVersion: bItem.pkg.version,
            currentVersion: tItem.pkg.version,
            fixedVersions: tItem.adv.fixedVersions,
            advisoryAliases: tItem.adv.aliases,
            advisoryReferences: tItem.adv.references,
            baselineFiles: bItem.pkg.sourceFiles,
            targetFiles: tItem.pkg.sourceFiles,
            baselineLine: null,
            targetLine: null,
            sanitizedEvidence: `${tItem.pkg.name}@${tItem.pkg.version}`,
          })
          break
        }
      }
    }
  })

  const baseDepsSet = new Set(
    (baseline.dependencies?.dependencies ?? [])
      .filter((d) => d.versionResolved && d.resolvedVersion)
      .map((d) => `${d.ecosystem}:${d.name}:${d.resolvedVersion}`),
  )

  targetVulns.forEach((tItem, tIdx) => {
    if (matchedTargetDep.has(tIdx)) return
    const status = !sameRepository ? 'TARGET_ONLY' : 'NEW'
    const attribution = !sameRepository
      ? 'NONE'
      : baseDepsSet.has(`${tItem.pkg.ecosystem}:${tItem.pkg.name}:${tItem.pkg.version}`)
        ? 'ADVISORY_DB_UPDATE'
        : 'DEPENDENCY_CHANGE'
    findings.push({
      id: tItem.adv.advisoryId,
      findingType: 'DEPENDENCY',
      category: 'Dependency Vulnerability',
      severity: tItem.adv.severity,
      confidence: 'CONFIRMED',
      status,
      attribution,
      title: tItem.adv.summary,
      packageName: tItem.pkg.name,
      previousVersion: null,
      currentVersion: tItem.pkg.version,
      fixedVersions: tItem.adv.fixedVersions,
      advisoryAliases: tItem.adv.aliases,
      advisoryReferences: tItem.adv.references,
      baselineFiles: [],
      targetFiles: tItem.pkg.sourceFiles,
      baselineLine: null,
      targetLine: null,
      sanitizedEvidence: `${tItem.pkg.name}@${tItem.pkg.version}`,
    })
  })

  const targetDepUnavailable =
    !target.vulnerabilities ||
    target.vulnerabilities.status === 'UNAVAILABLE' ||
    target.vulnerabilities.status === 'NOT_MEASURED'
  const targetUnscanned = new Set(
    (target.vulnerabilities?.notScannedPackages ?? []).map((s) => s.split(' (')[0]),
  )

  baseVulns.forEach((bItem, bIdx) => {
    if (matchedBaseDep.has(bIdx)) return
    const isIndeterminate =
      sameRepository &&
      (targetDepUnavailable || target.truncated || targetUnscanned.has(bItem.pkg.name))
    findings.push({
      id: bItem.adv.advisoryId,
      findingType: 'DEPENDENCY',
      category: 'Dependency Vulnerability',
      severity: bItem.adv.severity,
      confidence: 'CONFIRMED',
      status: !sameRepository
        ? 'BASELINE_ONLY'
        : isIndeterminate
          ? 'INDETERMINATE'
          : 'RESOLVED',
      attribution: isIndeterminate ? 'SCAN_COVERAGE' : sameRepository ? 'DEPENDENCY_CHANGE' : 'NONE',
      title: bItem.adv.summary,
      packageName: bItem.pkg.name,
      previousVersion: bItem.pkg.version,
      currentVersion: null,
      fixedVersions: bItem.adv.fixedVersions,
      advisoryAliases: bItem.adv.aliases,
      advisoryReferences: bItem.adv.references,
      baselineFiles: bItem.pkg.sourceFiles,
      targetFiles: [],
      baselineLine: null,
      targetLine: null,
      sanitizedEvidence: `${bItem.pkg.name}@${bItem.pkg.version}`,
    })
  })

  const baseSrc = baseline.securityScan?.findings ?? []
  const targetSrc = target.securityScan?.findings ?? []
  const matchedBaseSrc = new Set<number>()
  const matchedTargetSrc = new Set<number>()

  targetSrc.forEach((tf, tIdx) => {
    for (let bIdx = 0; bIdx < baseSrc.length; bIdx++) {
      if (matchedBaseSrc.has(bIdx)) continue
      const bf = baseSrc[bIdx]
      if (bf.ruleId === tf.ruleId && bf.evidence.trim() === tf.evidence.trim()) {
        matchedBaseSrc.add(bIdx)
        matchedTargetSrc.add(tIdx)
        findings.push({
          id: tf.ruleId,
          findingType: 'SOURCE_CODE',
          category: tf.category,
          severity: tf.severity,
          confidence: tf.confidence,
          status: sameRepository ? 'UNCHANGED' : 'SHARED',
          attribution: 'NONE',
          title: tf.category,
          packageName: null,
          previousVersion: null,
          currentVersion: null,
          fixedVersions: [],
          advisoryAliases: [],
          advisoryReferences: [],
          baselineFiles: [bf.filePath],
          targetFiles: [tf.filePath],
          baselineLine: bf.startLine > 0 ? bf.startLine : null,
          targetLine: tf.startLine > 0 ? tf.startLine : null,
          sanitizedEvidence: tf.evidence,
        })
        break
      }
    }
  })

  targetSrc.forEach((tf, tIdx) => {
    if (matchedTargetSrc.has(tIdx)) return
    findings.push({
      id: tf.ruleId,
      findingType: 'SOURCE_CODE',
      category: tf.category,
      severity: tf.severity,
      confidence: tf.confidence,
      status: sameRepository ? 'NEW' : 'TARGET_ONLY',
      attribution: sameRepository ? 'CODE_CHANGE' : 'NONE',
      title: tf.category,
      packageName: null,
      previousVersion: null,
      currentVersion: null,
      fixedVersions: [],
      advisoryAliases: [],
      advisoryReferences: [],
      baselineFiles: [],
      targetFiles: [tf.filePath],
      baselineLine: null,
      targetLine: tf.startLine > 0 ? tf.startLine : null,
      sanitizedEvidence: tf.evidence,
    })
  })

  const targetSrcUnavailable = !target.securityScan || target.securityScan.status === 'NOT_MEASURED'
  baseSrc.forEach((bf, bIdx) => {
    if (matchedBaseSrc.has(bIdx)) return
    const isIndeterminate = sameRepository && (targetSrcUnavailable || target.truncated)
    findings.push({
      id: bf.ruleId,
      findingType: 'SOURCE_CODE',
      category: bf.category,
      severity: bf.severity,
      confidence: bf.confidence,
      status: !sameRepository
        ? 'BASELINE_ONLY'
        : isIndeterminate
          ? 'INDETERMINATE'
          : 'RESOLVED',
      attribution: isIndeterminate ? 'SCAN_COVERAGE' : sameRepository ? 'CODE_CHANGE' : 'NONE',
      title: bf.category,
      packageName: null,
      previousVersion: null,
      currentVersion: null,
      fixedVersions: [],
      advisoryAliases: [],
      advisoryReferences: [],
      baselineFiles: [bf.filePath],
      targetFiles: [],
      baselineLine: bf.startLine > 0 ? bf.startLine : null,
      targetLine: null,
      sanitizedEvidence: bf.evidence,
    })
  })

  findings.sort((a, b) => severityRank(a.severity) - severityRank(b.severity))

  const findingStatusCounts: Record<string, number> = {}
  for (const f of findings) {
    findingStatusCounts[f.status] = (findingStatusCounts[f.status] ?? 0) + 1
  }

  const uniqueBySha = new Map<string, RepositoryInspectResponse>()
  for (const snap of [baseline, target, ...extraSnapshots]) {
    if (snap && snap.commitSha && !uniqueBySha.has(snap.commitSha)) {
      uniqueBySha.set(snap.commitSha, snap)
    }
  }
  const trend: SecurityRiskTrendPoint[] = []
  if (uniqueBySha.size >= 3) {
    for (const snap of uniqueBySha.values()) {
      if (sameRepository && snap.repository.toLowerCase() !== baseline.repository.toLowerCase()) {
        continue
      }
      const d = snap.securityDashboard
      if (!d || d.dependencyRiskScore === null) continue
      if (baseDash && d.scoringVersion !== baseDash.scoringVersion) continue
      const totalFindings = Object.values(d.combinedSeverityCounts ?? {}).reduce((a, b) => a + b, 0)
      trend.push({
        repository: snap.repository,
        commitSha: snap.commitSha,
        shortSha: snap.shortSha,
        scannedAt: d.scannedAt,
        dependencyRiskScore: d.dependencyRiskScore,
        riskLevel: d.riskLevel,
        vulnerableDependencyPercent: d.vulnerableDependencyPercent,
        provisional: d.provisional,
        totalFindings,
      })
    }
  }

  return {
    sameRepository,
    comparisonMode: sameRepository ? 'SAME_REPOSITORY' : 'CROSS_REPOSITORY',
    baselineRepository: baseline.repository,
    baselineCommitSha: baseline.commitSha,
    baselineScannedAt: baseDash?.scannedAt ?? null,
    targetRepository: target.repository,
    targetCommitSha: target.commitSha,
    targetScannedAt: targetDash?.scannedAt ?? null,
    scoresComparable,
    scoreComparisonNote,
    baselineRiskScore: baseScore,
    targetRiskScore: targetScore,
    riskScoreDelta,
    baselineVulnerablePercent: baseVulnPct,
    targetVulnerablePercent: targetVulnPct,
    vulnerablePercentDelta,
    baselineDependencyCoverage: baseDash?.dependencyScanCoveragePercent ?? 0,
    targetDependencyCoverage: targetDash?.dependencyScanCoveragePercent ?? 0,
    baselineSourceCoverage: baseDash?.sourceScanCoveragePercent ?? 0,
    targetSourceCoverage: targetDash?.sourceScanCoveragePercent ?? 0,
    baselineSeverityCounts,
    targetSeverityCounts,
    severityDeltas,
    findingStatusCounts,
    findings,
    trend: trend.length >= 3 ? trend : [],
  }
}
