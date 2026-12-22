import { describe, expect, it } from 'vitest'

import { AIClientError } from './aiClient'
import { buildLabAnswerRequest, isLabAnswerEvaluation, outcomeFromEvaluation, requestLabAnswerEvaluation } from './labAnswerEvaluation'

import type { LabAnswerEvaluation } from './aiClient'

const settings = { provider: 'ollama' as const, model: '', allowFallback: false, explanationLanguage: 'bilingual' as const, selfReportedLevel: 'B1' }

const concept = { id: 'db-index', term: 'database index', facts: ['An index avoids a full table scan.'] }

const evaluation: LabAnswerEvaluation = {
    schemaVersion: 'lab-answer-v1',
    technical: { verdict: 'correct', accurate: ['avoids a scan'], wrong: [], missing: [], confidence: 0.8, needsHumanCheck: false },
    language: { grammar: 'problem', vocabulary: 'ok', naturalness: 'ok', tone: 'ok', issues: [{ original: 'a', corrected: 'an', category: 'article', explanation: '', explanationPersian: '' }], correct: false },
    communication: { structure: 'ok', completeness: 'ok', tradeoffs: 'problem', notes: [], met: true },
    naturalVersion: 'An index avoids a full table scan.',
    naturalVersionPersian: '',
    alternatives: [],
    followUp: '',
    completeAnswer: 'A database index is a separate structure that lets the database find rows without scanning the whole table.',
    technicalExplanation: 'ایندکس جست‌وجو را بدون پویش کامل جدول سریع می‌کند.',
    vocabulary: [{ term: 'full table scan', meaningPersian: 'پویش کامل جدول', contextPersian: 'خواندن تک‌تک سطرها', example: 'Without an index the query does a full table scan.' }],
}

describe('buildLabAnswerRequest', () => {
    it('sends author-verified facts as the technical rubric', () => {
        const request = buildLabAnswerRequest({ prompt: 'Explain an index.' }, concept, ' my answer ', 'voice', settings)

        expect(request).toMatchObject({ task: 'Explain an index.', answer: 'my answer', answerMode: 'voice' })
        expect(request.concept?.facts).toEqual(['An index avoids a full table scan.'])
    })

    it('sends no concept when there are no facts, so the gateway cannot guess', () => {
        expect(buildLabAnswerRequest({ prompt: 'p' }, { id: 'c', term: 't', facts: [] }, 'a', 'text', settings).concept).toBeNull()
        expect(buildLabAnswerRequest({ prompt: 'p' }, null, 'a', 'text', settings).concept).toBeNull()
    })

    it('passes an audience through so tone is judged against it', () => {
        expect(buildLabAnswerRequest({ prompt: 'p', audience: 'a non-technical client' }, null, 'a', 'text', settings).audience).toBe('a non-technical client')
    })
})

describe('requestLabAnswerEvaluation', () => {
    const request = buildLabAnswerRequest({ prompt: 'p' }, concept, 'answer', 'text', settings)

    it('returns the evaluation on success', async () => {
        const result = await requestLabAnswerEvaluation(async () => ({ evaluation, meta: { provider: 'ollama', model: 'm', fallbackUsed: false } } as never), request)

        expect(result).toMatchObject({ source: 'ai', provider: 'ollama', model: 'm' })
    })

    it('never throws when the provider fails', async () => {
        const result = await requestLabAnswerEvaluation(async () => { throw new AIClientError('timeout', 'slow') }, request)

        expect(result.source).toBe('unavailable')
        expect(result.source === 'unavailable' && result.message.length).toBeGreaterThan(0)
    })

    it('rejects a gateway response of the wrong shape instead of showing it', async () => {
        const result = await requestLabAnswerEvaluation(async () => ({ evaluation: { technical: {} }, meta: {} } as never), request)

        expect(result).toMatchObject({ source: 'unavailable', code: 'invalid-model-output' })
    })

    it('refuses an empty answer without calling the gateway', async () => {
        let called = false
        const result = await requestLabAnswerEvaluation(async () => { called = true; return {} as never }, { ...request, answer: '   ' })

        expect(result).toEqual({ source: 'rejected', reason: 'empty' })
        expect(called).toBe(false)
    })

    it('guards the schema version', () => {
        expect(isLabAnswerEvaluation({ ...evaluation, schemaVersion: 'other' })).toBe(false)
        expect(isLabAnswerEvaluation(evaluation)).toBe(true)
    })

    it('still accepts an evaluation recorded before the answer-review redesign', () => {
        /* Evaluations saved by older builds (and gateways that never send the new
         * sections) keep validating — the new sections are additive and optional. */
        const legacy: Record<string, unknown> = { ...evaluation }

        delete legacy.completeAnswer
        delete legacy.technicalExplanation
        delete legacy.vocabulary

        expect(isLabAnswerEvaluation(legacy)).toBe(true)
    })
})

describe('outcomeFromEvaluation', () => {
    it('reads each axis on its own', () => {
        expect(outcomeFromEvaluation(evaluation, 'db-index')).toEqual({ conceptId: 'db-index', technical: 'correct', languageIssues: 1, communicationMet: true })
    })

    it('carries cannot-judge through unchanged', () => {
        const unanchored = { ...evaluation, technical: { ...evaluation.technical, verdict: 'cannot-judge' as const } }

        expect(outcomeFromEvaluation(unanchored, 'db-index').technical).toBe('cannot-judge')
    })

    it('omits the concept when the task had none', () => {
        expect(outcomeFromEvaluation(evaluation).conceptId).toBeUndefined()
    })
})
