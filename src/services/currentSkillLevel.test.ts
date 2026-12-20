import { describe, expect, it } from 'vitest'

import { deriveCurrentSkillLevels, deriveSkillLevel } from './currentSkillLevel'
import type { DimensionResult, GapDimension, SkillGapReport } from '../types/skillGap'

function dim(
    dimension: GapDimension,
    classification: DimensionResult['classification'],
    estimate: number | null,
    observations: number,
    distinctDays = 2,
): DimensionResult {
    return {
        dimension,
        estimate,
        classification,
        observations,
        distinctDays,
        recent: { observations, successes: 0 },
        earlier: { observations: 0, successes: 0 },
        lastObservedAt: 1,
        confidence: 'medium',
        trend: 'unknown',
        why: 'test',
        recommendation: null,
    }
}

function report(dimensions: DimensionResult[]): SkillGapReport {
    return { generatedAt: 1, dimensions, patterns: [] }
}

describe('currentSkillLevel projection', () => {
    it('returns not_assessed with no anchor and no evidence — never A1 by default', () => {
        const result = deriveSkillLevel('vocabulary', {
            gaps: report([dim('vocabRecognition', 'insufficient', null, 1)]),
            assessed: {},
            now: 10,
        })

        expect(result.level).toBeNull()
        expect(result.status).toBe('not_assessed')
        expect(result.confidence).toBe(0)
    })

    it('refuses to invent a CEFR band from evidence alone when there is no assessed anchor', () => {
        const result = deriveSkillLevel('vocabulary', {
            gaps: report([dim('vocabRecall', 'strength', 90, 20)]),
            assessed: {},
            now: 10,
        })

        expect(result.level).toBeNull()
        expect(result.status).toBe('provisional')
        expect(result.reason).toMatch(/placement/i)
    })

    it('confirms the assessed level when independent evidence is strong', () => {
        const result = deriveSkillLevel('vocabulary', {
            gaps: report([
                dim('vocabRecognition', 'strength', 90, 15, 3),
                dim('vocabRecall', 'strength', 85, 12, 3),
            ]),
            assessed: { vocabulary: 'B2' },
            now: 10,
        })

        expect(result.level).toBe('B2')
        expect(result.status).toBe('assessed')
        expect(result.confidence).toBeGreaterThan(0.5)
    })

    it('reads BELOW the assessed level when evidence shows a weakness (regression case)', () => {
        const result = deriveSkillLevel('grammar', {
            gaps: report([
                dim('grammarAccuracy', 'weakness', 40, 12, 3),
                dim('sentenceConstruction', 'developing', 60, 10, 3),
            ]),
            assessed: { grammar: 'B1' },
            now: 10,
        })

        expect(result.level).toBe('A2')
        expect(result.status).toBe('provisional')
        expect(result.reason).toMatch(/weakness/i)
    })

    it('never raises the level above the assessed anchor, even with strong evidence', () => {
        const result = deriveSkillLevel('reading', {
            gaps: report([dim('reading', 'strength', 95, 30, 5)]),
            assessed: { reading: 'A2' },
            now: 10,
        })

        expect(result.level).toBe('A2')
    })

    it('holds at the anchor, provisional, when there is an anchor but no independent evidence yet', () => {
        const result = deriveSkillLevel('listening', {
            gaps: report([dim('listening', 'insufficient', null, 2)]),
            assessed: { listening: 'B1' },
            now: 10,
        })

        expect(result.level).toBe('B1')
        expect(result.status).toBe('provisional')
    })

    it('does not let one skill\'s evidence leak into another', () => {
        const levels = deriveCurrentSkillLevels({
            gaps: report([dim('vocabRecognition', 'strength', 90, 20, 3)]),
            assessed: { vocabulary: 'B2' },
            now: 10,
        })

        expect(levels.vocabulary.level).toBe('B2')
        expect(levels.speaking.level).toBeNull()
        expect(levels.writing.status).toBe('not_assessed')
    })

    it('confidence is bounded to [0.2, 0.8] whenever a level is produced', () => {
        const result = deriveSkillLevel('reading', {
            gaps: report([dim('reading', 'strength', 100, 500, 50)]),
            assessed: { reading: 'B2' },
            now: 10,
        })

        expect(result.confidence).toBeLessThanOrEqual(0.8)
        expect(result.confidence).toBeGreaterThanOrEqual(0.2)
    })
})
