import { describe, expect, it } from 'vitest'
import { compareOverallScores, formatPointDelta } from './comparison'
import type { ComplexityScoreResult } from './types'

function makeScore(
  overallScore: number,
  scoringVersion: string,
  measuredIds: string[],
): ComplexityScoreResult {
  const allIds = ['codebase_size', 'architecture_signals', 'dependencies', 'api_surface', 'database_structure']
  return {
    scoringVersion,
    commitSha: 'abc1234',
    overallScore,
    difficultyBand: 'Intermediate',
    status: measuredIds.length === allIds.length ? 'MEASURED' : 'PROVISIONAL',
    provisional: measuredIds.length < allIds.length,
    measuredWeightCoverage: measuredIds.length * 20,
    summary: '',
    categories: allIds.map((id) => ({
      id,
      name: id,
      weight: 20,
      score: measuredIds.includes(id) ? 50 : null,
      status: measuredIds.includes(id) ? 'MEASURED' : 'NOT_MEASURED',
      inputs: {},
      explanation: '',
      evidencePaths: [],
    })),
    testObservation: {
      testFileCount: 0,
      status: 'MEASURED',
      note: '',
      evidencePaths: [],
    },
  }
}

describe('comparison helpers', () => {
  it('formats known point differences accurately', () => {
    expect(formatPointDelta(78, 32)).toBe('+46 points')
    expect(formatPointDelta(32, 78)).toBe('-46 points')
    expect(formatPointDelta(50, 50)).toBe('0 points')

    const a = makeScore(78, 'v1.0.0', ['codebase_size', 'dependencies'])
    const b = makeScore(32, 'v1.0.0', ['codebase_size', 'dependencies'])
    const result = compareOverallScores(a, b)
    expect(result.comparable).toBe(true)
    expect(result.deltaText).toBe('+46 points')
  })

  it('flags mismatched scoring versions as not directly comparable', () => {
    const a = makeScore(78, 'v1.0.0', ['codebase_size', 'dependencies'])
    const b = makeScore(32, 'v2.0.0', ['codebase_size', 'dependencies'])
    const result = compareOverallScores(a, b)
    expect(result.comparable).toBe(false)
    expect(result.reason).toContain('scoring versions differ')
  })

  it('flags different measured categories as not directly comparable', () => {
    const a = makeScore(78, 'v1.0.0', ['codebase_size', 'dependencies', 'api_surface'])
    const b = makeScore(32, 'v1.0.0', ['codebase_size', 'dependencies'])
    const result = compareOverallScores(a, b)
    expect(result.comparable).toBe(false)
    expect(result.reason).toContain('measured categories differ')
  })
})
