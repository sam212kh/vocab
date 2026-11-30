import { describe, expect, it } from 'vitest'

import { emptyCounts, summarizeItem } from './evidenceEngine'
import { buildSkillMeasurements } from './progressMeasurement'

const now = 1_000 * 24 * 60 * 60 * 1000
const entry = (mode: 'recognition' | 'recall', ok: boolean, independent = true) => ({
    t: now - 24 * 60 * 60 * 1000,
    mode,
    ok,
    independent,
    verified: true,
})

const gaps = (observations = 0) => ({
    generatedAt: now,
    dimensions: Array.from(['vocabRecognition', 'vocabRecall', 'sentenceConstruction', 'grammarAccuracy', 'listening', 'reading', 'writing', 'speakingFluency', 'naturalExpression', 'contextualUsage'], dimension => ({
        dimension: dimension as never,
        estimate: observations ? 75 : null,
        classification: observations ? 'strength' as const : 'insufficient' as const,
        observations,
        distinctDays: observations ? 2 : 0,
        recent: { observations, successes: observations },
        earlier: { observations: 0, successes: 0 },
        lastObservedAt: observations ? now : null,
        confidence: observations >= 20 ? 'high' as const : observations >= 8 ? 'medium' as const : 'low' as const,
        trend: 'steady' as const,
        why: 'test',
        recommendation: null,
    })),
    patterns: [],
})

describe('progress measurements', () => {
    it('keeps assisted vocabulary successes separate from independent evidence', () => {
        const item = {
            key: 'lex:approach', kind: 'word' as const, firstSeenAt: now, lastAt: now,
            counts: emptyCounts(), exposures: 0,
            entries: [entry('recall', true), entry('recall', true, false)],
        }
        const result = buildSkillMeasurements(gaps(8), [summarizeItem(item, now)])[0]

        expect(result.observed).toBe(16)
        expect(result.independentSuccesses).toBe(16)
        expect(result.assistedSuccesses).toBe(1)
    })

    it('does not manufacture a measurement when a skill has no observations', () => {
        const result = buildSkillMeasurements(gaps(), [])[2]

        expect(result).toMatchObject({ skill: 'listening', observed: 0, estimate: null, classification: 'insufficient' })
    })
})
