import { beforeEach, describe, expect, it } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'

import { LAB_STORAGE_KEY, migrateLabState, useEngineeringLabStore } from './engineeringLab'

import type { LabScenarioState, LabTurn } from '../types/engineeringLab'

describe('engineeringLab store', () => {
    beforeEach(() => {
        localStorage.clear()
        setActivePinia(createPinia())
    })

    it('records visited steps once and remembers where to resume', () => {
        const lab = useEngineeringLabStore()

        lab.completeStep('m1', 'teach')
        lab.completeStep('m1', 'teach')
        lab.visit('m1', 'check')

        expect(lab.stepsDone('m1')).toEqual(['teach'])
        expect(lab.state.last).toEqual({ moduleId: 'm1', step: 'check' })
    })

    it('persists across reloads', () => {
        useEngineeringLabStore().completeStep('m1', 'listen')
        setActivePinia(createPinia())

        expect(useEngineeringLabStore().stepsDone('m1')).toEqual(['listen'])
        expect(localStorage.getItem(LAB_STORAGE_KEY)).toBeTruthy()
    })

    it('keeps and clears drafts, and caps their number', () => {
        const lab = useEngineeringLabStore()

        lab.setDraft('m1', 't1', 'hello')
        expect(lab.draftFor('m1', 't1')).toBe('hello')

        lab.setDraft('m1', 't1', '   ')
        expect(lab.draftFor('m1', 't1')).toBe('')

        for (let i = 0; i < 60; i++) lab.setDraft('m1', `t${i}`, 'x')
        expect(Object.keys(lab.state.drafts).length).toBeLessThanOrEqual(40)
    })

    it('sanitizes corrupt stored data', () => {
        const state = migrateLabState({ modules: { a: { done: ['teach', 'bogus', 'teach'], updatedAt: 'x' }, b: null }, last: { moduleId: 1, step: 'teach' }, drafts: { k: 5 } })

        expect(state.modules.a.done).toEqual(['teach'])
        expect(state.modules.b).toBeUndefined()
        expect(state.last).toBeNull()
        expect(state.drafts).toEqual({})
        expect(migrateLabState(null)).toEqual({ modules: {}, last: null, drafts: {}, scenarios: {}, prompts: {}, daily: null })
    })
})

describe('scenario transcripts', () => {
    beforeEach(() => {
        localStorage.clear()
        setActivePinia(createPinia())
    })

    const state = (over: Partial<LabScenarioState> = {}): LabScenarioState => ({ ...base(), ...over })

    function base(): LabScenarioState {
        return {
            scenarioId: 'api-incident',
            stepIndex: 1,
            turns: [{ role: 'ai' as const, text: 'hi', stepId: 's1', at: 1 }],
            status: 'active' as const,
            startedAt: 1,
            incompleteSteps: [],
            hintedSteps: [],
            modelAnsweredSteps: [],
            metSteps: ['s1'],
        }
    }

    it('saves and resumes a scenario across reloads', () => {
        useEngineeringLabStore().saveScenario(state())
        setActivePinia(createPinia())

        expect(useEngineeringLabStore().scenarioState('api-incident')).toMatchObject({ stepIndex: 1, metSteps: ['s1'] })
    })

    it('caps the transcript without losing progress', () => {
        const turns: LabTurn[] = Array.from({ length: 90 }, (_, i) => ({ role: 'learner', text: `t${i}`, stepId: 's1', at: i }))

        useEngineeringLabStore().saveScenario(state({ turns }))

        const saved = useEngineeringLabStore().scenarioState('api-incident')

        expect(saved?.turns.length).toBe(60)
        expect(saved?.turns.at(-1)?.text).toBe('t89')
        expect(saved?.stepIndex).toBe(1)
    })

    it('saves and resumes a persisted step model answer across reloads', () => {
        const help = {
            schemaVersion: 'model-answer-v1' as const,
            modelAnswer: 'When did it start?', modelAnswerPersian: '',
            hint: '', hintPersian: '', opening: '', openingPersian: '',
            vocabulary: [], patterns: [], grammarNote: '', grammarNotePersian: '',
        }

        useEngineeringLabStore().saveScenario(state({ stepModelAnswers: { s1: help } }))
        setActivePinia(createPinia())

        expect(useEngineeringLabStore().scenarioState('api-incident')?.stepModelAnswers).toEqual({ s1: help })
    })

    it('drops a corrupt stepModelAnswers entry instead of surfacing a broken card', () => {
        const migrated = migrateLabState({
            scenarios: {
                good: {
                    scenarioId: 'good', stepIndex: 1, status: 'active', startedAt: 1, metSteps: [], turns: [],
                    stepModelAnswers: { s1: { modelAnswer: 'ok' }, s2: 'not an object', s3: { modelAnswerPersian: 'missing modelAnswer' } },
                },
            },
        })

        expect(migrated.scenarios.good.stepModelAnswers).toEqual({
            s1: {
                schemaVersion: 'model-answer-v1', modelAnswer: 'ok', modelAnswerPersian: '',
                hint: '', hintPersian: '', opening: '', openingPersian: '',
                vocabulary: [], patterns: [], grammarNote: '', grammarNotePersian: '',
            },
        })
    })

    it('forgets a scenario on request', () => {
        const lab = useEngineeringLabStore()

        lab.saveScenario(state())
        lab.resetScenario('api-incident')

        expect(lab.scenarioState('api-incident')).toBeNull()
    })

    it('sanitizes corrupt stored scenarios and never grants independence by omission', () => {
        const migrated = migrateLabState({
            scenarios: {
                good: { scenarioId: 'good', stepIndex: 2, status: 'bogus', startedAt: 5, metSteps: ['a', 7], turns: [
                    { role: 'learner', text: 'ok', stepId: 's1', at: 1, assisted: 'yes' },
                    { role: 'nobody', text: 'x', stepId: 's1', at: 1 },
                    null,
                ] },
                bad: { stepIndex: 1 },
            },
        })

        expect(migrated.scenarios.bad).toBeUndefined()
        expect(migrated.scenarios.good.status).toBe('active')
        expect(migrated.scenarios.good.metSteps).toEqual(['a'])
        expect(migrated.scenarios.good.turns).toHaveLength(1)
        expect(migrated.scenarios.good.turns[0].assisted).toBeUndefined()
    })
})

describe('prompt workshop attempts', () => {
    beforeEach(() => {
        localStorage.clear()
        setActivePinia(createPinia())
    })

    it('stores an attempt and returns it', () => {
        const lab = useEngineeringLabStore()

        lab.savePromptAttempt({ challengeId: 'laravel-endpoint', draft: 'typing', submissions: [{ text: 'mine', at: 1 }], revealedAt: null })

        expect(lab.promptAttempt('laravel-endpoint')?.submissions).toEqual([{ text: 'mine', at: 1 }])
        expect(lab.promptAttempt('nope')).toBeNull()
    })

    it('survives a reload', () => {
        const lab = useEngineeringLabStore()

        lab.savePromptAttempt({ challengeId: 'c', draft: '', submissions: [{ text: 'mine', at: 1 }], revealedAt: 9 })

        setActivePinia(createPinia())

        const reloaded = useEngineeringLabStore()

        expect(reloaded.promptAttempt('c')?.revealedAt).toBe(9)
    })

    it('does not let corrupt storage unlock the reference prompt', () => {
        /* Submissions that cannot be read must leave the learner still needing to write. */
        const state = migrateLabState({ prompts: { c: { challengeId: 'c', submissions: [{ text: '  ', at: 1 }, 'junk', { text: 'ok' }], revealedAt: 'soon' } } })

        expect(state.prompts.c.submissions).toEqual([])
        expect(state.prompts.c.revealedAt).toBeNull()
    })

    it('drops an attempt with no challenge id', () => {
        expect(migrateLabState({ prompts: { '': { submissions: [] } } }).prompts).toEqual({})
    })

    it('caps stored submissions', () => {
        const many = Array.from({ length: 20 }, (_, index) => ({ text: `p${index}`, at: index }))
        const state = migrateLabState({ prompts: { c: { challengeId: 'c', submissions: many, revealedAt: null } } })

        expect(state.prompts.c.submissions.length).toBe(8)
        expect(state.prompts.c.submissions.at(-1)?.text).toBe('p19')
    })
})

describe('daily challenge state', () => {
    beforeEach(() => {
        localStorage.clear()
        setActivePinia(createPinia())
    })

    it('round-trips through storage', () => {
        const lab = useEngineeringLabStore()

        lab.saveDaily({ day: '2026-03-05', itemId: 'd-explain-index', completedDay: '2026-03-05', seen: ['d-explain-index'], streak: 3, lastCompletedDay: '2026-03-05' })

        setActivePinia(createPinia())

        expect(useEngineeringLabStore().dailyState()?.streak).toBe(3)
    })

    it('drops a streak that has no completion behind it', () => {
        const state = migrateLabState({ daily: { day: '2026-03-05', itemId: 'x', seen: [], streak: 99, lastCompletedDay: null } })

        expect(state.daily?.streak).toBe(0)
    })

    it('rejects malformed day keys rather than trusting them', () => {
        const state = migrateLabState({ daily: { day: 'yesterday', itemId: 'x', completedDay: '5/3/2026', seen: ['a', 7], streak: -4, lastCompletedDay: 'soon' } })

        expect(state.daily).toEqual({ day: '', itemId: 'x', completedDay: null, seen: ['a'], streak: 0, lastCompletedDay: null })
    })

    it('keeps no daily state when none was stored', () => {
        expect(migrateLabState({}).daily).toBeNull()
    })
})
