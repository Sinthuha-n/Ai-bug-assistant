import type { ComplexityCategoryScore, ComplexityScoreResult } from './types'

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
