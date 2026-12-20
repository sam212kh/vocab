import { describe, expect, it } from 'vitest'

import { AIClientError } from './aiClient'
import { buildScenarioTurnRequest, isScenarioTurn, requestScenarioTurn } from './labScenarioService'
import { appendLearnerTurn, startScenario } from './labSimulation'

import type { LabScenario } from '../types/engineeringLab'

const settings = { provider: 'ollama' as const, model: '', allowFallback: false, explanationLanguage: 'bilingual' as const, selfReportedLevel: 'B2' }

const scenario: LabScenario = {
    id: 's', title: 'T', titlePersian: 'ت', role: 'teammate', learnerRole: 'Engineer',
    situation: 'Slow endpoint.', situationPersian: '', completionCriteria: '',
    concepts: [{ id: 'db-index', term: 'database index', facts: ['An index avoids a full scan.'] }],
    steps: [
        { id: 's1', objective: 'Ask questions.', objectivePersian: '', aiOpening: 'It is slow.', expects: ['clarify'], maxTurns: 3 },
        { id: 's2', objective: 'Explain the cause.', objectivePersian: '', aiOpening: 'Why?', expects: ['hypothesis'], maxTurns: 3, conceptIds: ['db-index'], snippet: 'SELECT * FROM orders', audience: 'a non-technical client' },
    ],
}

const turn = { schemaVersion: 'lab-scenario-v1', reply: 'Since an hour ago.', stepStatus: 'continue', technical: { verdict: 'cannot-judge', wrong: [] } }

describe('buildScenarioTurnRequest', () => {
    it('sends only the current step transcript and the step framing', () => {
        const state = appendLearnerTurn(scenario, startScenario(scenario, 0), { text: 'When did it start?', inputMethod: 'text' })
        const request = buildScenarioTurnRequest(scenario, scenario.steps[0], state, settings)

        expect(request.transcript).toEqual([
            { role: 'ai', text: 'It is slow.' },
            { role: 'learner', text: 'When did it start?' },
        ])
        expect(request.scenario).toEqual({ role: 'teammate', situation: 'Slow endpoint.', learnerRole: 'Engineer' })
        expect(request.step.facts).toBeUndefined()
    })

    it('carries facts, snippet and audience for a step that has them', () => {
        const state = { ...startScenario(scenario, 0), stepIndex: 1 }
        const request = buildScenarioTurnRequest(scenario, scenario.steps[1], state, settings)

        expect(request.step).toMatchObject({ term: 'database index', snippet: 'SELECT * FROM orders', audience: 'a non-technical client' })
        expect(request.step.facts).toEqual(['An index avoids a full scan.'])
    })

    it('sends no facts when the step names a concept the scenario does not define', () => {
        const orphan = { ...scenario, concepts: [] }
        const request = buildScenarioTurnRequest(orphan, orphan.steps[1], startScenario(orphan, 0), settings)

        expect(request.step.facts).toBeUndefined()
        expect(request.step.term).toBeUndefined()
    })
})

describe('requestScenarioTurn', () => {
    const request = buildScenarioTurnRequest(scenario, scenario.steps[0], startScenario(scenario, 0), settings)

    it('returns the turn on success', async () => {
        const result = await requestScenarioTurn(async () => ({ turn, meta: { provider: 'ollama', model: 'm', fallbackUsed: true } } as never), request)

        expect(result).toMatchObject({ source: 'ai', provider: 'ollama', fallbackUsed: true })
    })

    it('never throws when the provider fails', async () => {
        const result = await requestScenarioTurn(async () => { throw new AIClientError('timeout', 'slow') }, request)

        expect(result.source).toBe('unavailable')
    })

    it('rejects a malformed turn rather than showing it', async () => {
        const result = await requestScenarioTurn(async () => ({ turn: { reply: 'hi' }, meta: {} } as never), request)

        expect(result).toMatchObject({ source: 'unavailable', code: 'invalid-model-output' })
        expect(isScenarioTurn({ ...turn, reply: '' })).toBe(false)
    })
})
