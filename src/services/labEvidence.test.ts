import { describe, expect, it } from 'vitest'

import { evidenceForLabAnswer, exposureInputs } from './labEvidence'

import type { LabAnswerEvidenceInput } from './labEvidence'

const base: LabAnswerEvidenceInput = {
    moduleKey: 'technical/sql-indexing',
    objectiveId: 'explain-tradeoff',
    ctx: 'task-1',
    level: 'production',
    inputMethod: 'text',
    independent: true,
    verified: true,
    outcome: { conceptId: 'db-index', technical: 'correct', languageIssues: 0, communicationMet: true },
    expressions: [{ text: 'There is a trade-off here', ok: true }],
}

describe('evidenceForLabAnswer', () => {
    it('writes technical, language and communication as separate items', () => {
        const { evidence } = evidenceForLabAnswer(base)

        expect(evidence.map(e => e.key)).toEqual([
            'concept:db-index',
            'lex:there is a trade-off here',
            'objective:technical/sql-indexing#explain-tradeoff',
        ])
        expect(evidence.map(e => e.kind)).toEqual(['concept', 'expression', 'objective'])
    })

    it('fluent but technically wrong: language credit, concept failure', () => {
        const { evidence } = evidenceForLabAnswer({ ...base, outcome: { ...base.outcome, technical: 'incorrect' } })

        expect(evidence.find(e => e.kind === 'concept')?.ok).toBe(false)
        expect(evidence.find(e => e.kind === 'expression')?.ok).toBe(true)
    })

    it('partly correct is not a success', () => {
        const { evidence } = evidenceForLabAnswer({ ...base, outcome: { ...base.outcome, technical: 'partly' } })

        expect(evidence.find(e => e.kind === 'concept')?.ok).toBe(false)
    })

    it('cannot-judge writes no concept evidence', () => {
        const { evidence } = evidenceForLabAnswer({ ...base, outcome: { ...base.outcome, technical: 'cannot-judge' } })

        expect(evidence.some(e => e.kind === 'concept')).toBe(false)
    })

    it('unjudged communication writes no objective evidence', () => {
        const { evidence } = evidenceForLabAnswer({ ...base, outcome: { ...base.outcome, communicationMet: null } })

        expect(evidence.some(e => e.kind === 'objective')).toBe(false)
    })

    it('guided production and self-check never qualify', () => {
        const guided = evidenceForLabAnswer({ ...base, independent: false })
        const selfCheck = evidenceForLabAnswer({ ...base, verified: false })

        expect(guided.evidence.every(e => e.independent === false)).toBe(true)
        expect(selfCheck.evidence.every(e => e.verified === false)).toBe(true)
        expect(selfCheck.performance).toEqual([])
    })

    it('typed answer is never speaking evidence; voice is', () => {
        const typed = evidenceForLabAnswer(base)
        const voice = evidenceForLabAnswer({ ...base, inputMethod: 'voice', voiceConfidence: 0.9 })

        expect(typed.performance.some(p => p.skill === 'speaking')).toBe(false)
        expect(voice.performance.some(p => p.skill === 'speaking' && p.confidence === 0.9)).toBe(true)
        expect(typed.evidence.every(e => e.skill === 'writing')).toBe(true)
        expect(voice.evidence.every(e => e.skill === 'speaking')).toBe(true)
    })

    it('language performance is judged from language issues alone', () => {
        const wrongTech = evidenceForLabAnswer({ ...base, outcome: { ...base.outcome, technical: 'incorrect' } })
        const issues = evidenceForLabAnswer({ ...base, outcome: { ...base.outcome, languageIssues: 2 } })

        expect(wrongTech.performance[0].result).toBe('correct')
        expect(issues.performance[0].result).toBe('incorrect')
        expect(issues.performance.every(p => p.context === 'professional')).toBe(true)
    })

    it('application level records application mode', () => {
        const { evidence } = evidenceForLabAnswer({ ...base, level: 'application' })

        expect(evidence.every(e => e.mode === 'application')).toBe(true)
    })
})

describe('exposureInputs', () => {
    it('is view-only, never knowledge', () => {
        const inputs = exposureInputs(['Let me clarify that'], 'lesson-1')

        expect(inputs).toHaveLength(1)
        expect(inputs[0]).toMatchObject({ key: 'lex:let me clarify that', mode: 'view', ok: null })
    })
})
