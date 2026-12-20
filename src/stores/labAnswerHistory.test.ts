import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it } from 'vitest'

import { useLabAnswerHistoryStore } from './labAnswerHistory'

import type { LabAnswerEvaluation } from '../services/aiClient'

beforeEach(() => {
    setActivePinia(createPinia())
})

function makeEvaluation(verdict: 'correct' | 'incorrect'): LabAnswerEvaluation {
    return {
        schemaVersion: 'lab-answer-v1',
        technical: { verdict, accurate: [], wrong: [], missing: [], confidence: 0.8, needsHumanCheck: false },
        language: { grammar: 'ok', vocabulary: 'ok', naturalness: 'ok', tone: 'ok', issues: [], correct: true },
        communication: { structure: 'ok', completeness: 'ok', tradeoffs: 'not-applicable', notes: [], met: true },
        naturalVersion: 'n',
        naturalVersionPersian: 'ن',
        alternatives: [],
        followUp: '',
    }
}

describe('labAnswerHistory store', () => {
    it('stores a submission with its task key, text, assistance and independence', () => {
        const store = useLabAnswerHistoryStore()

        const submission = store.addSubmission('db-index/explain', 'An index speeds up lookups.', null, true)

        expect(submission.taskKey).toBe('db-index/explain')
        expect(submission.text).toBe('An index speeds up lookups.')
        expect(submission.assistance).toBeNull()
        expect(submission.independent).toBe(true)
        expect(submission.evaluations).toEqual([])
    })

    it('records assisted submissions as not independent, distinguishable from independent ones', () => {
        const store = useLabAnswerHistoryStore()

        const assisted = store.addSubmission('db-index/explain', 'Copied model answer text.', 'model', false)
        const independent = store.addSubmission('db-index/explain', 'My own explanation.', null, true)

        expect(assisted.assistance).toBe('model')
        expect(assisted.independent).toBe(false)
        expect(independent.assistance).toBeNull()
        expect(independent.independent).toBe(true)
    })

    it('never overwrites a previous attempt — a retry appends a new submission', () => {
        const store = useLabAnswerHistoryStore()

        store.addSubmission('db-index/explain', 'First attempt.', null, true)
        store.addSubmission('db-index/explain', 'Second attempt.', null, true)

        const history = store.getSubmissionsForTask('db-index/explain')

        expect(history).toHaveLength(2)
        expect(history.map(item => item.text)).toContain('First attempt.')
        expect(history.map(item => item.text)).toContain('Second attempt.')
    })

    it('returns submissions for a task newest-first', () => {
        const store = useLabAnswerHistoryStore()

        const first = store.addSubmission('db-index/explain', 'First entry.', null, true)
        first.submittedAt -= 1000

        store.addSubmission('db-index/explain', 'Second entry.', null, true)
        store.addSubmission('other-task/x', 'Unrelated.', null, true)

        const history = store.getSubmissionsForTask('db-index/explain')

        expect(history).toHaveLength(2)
        expect(history[0].text).toBe('Second entry.')
    })

    it('addEvaluation appends — a retried evaluation never overwrites an earlier one or the original text', () => {
        const store = useLabAnswerHistoryStore()
        const submission = store.addSubmission('db-index/explain', 'Original learner text.', null, true)

        store.addEvaluation(submission.id, makeEvaluation('incorrect'))
        store.addEvaluation(submission.id, makeEvaluation('correct'))

        const [stored] = store.getSubmissionsForTask('db-index/explain')

        expect(stored.evaluations).toHaveLength(2)
        expect(stored.evaluations[0].technical.verdict).toBe('incorrect')
        expect(stored.evaluations[1].technical.verdict).toBe('correct')
        expect(stored.text).toBe('Original learner text.')
    })

    it('persists submissions across store instances', () => {
        const first = useLabAnswerHistoryStore()
        first.addSubmission('db-index/explain', 'Persisted text.', 'hint', false)

        setActivePinia(createPinia())
        const second = useLabAnswerHistoryStore()

        expect(second.submissions).toHaveLength(1)
        expect(second.submissions[0].text).toBe('Persisted text.')
        expect(second.submissions[0].assistance).toBe('hint')
    })

    it('ignores a corrupt or hand-edited record rather than crashing', () => {
        localStorage.setItem(
            'english-upgrade-lab-answer-history',
            JSON.stringify({ __version: 1, data: [{ id: 'bad' }, null, 'not-an-object'] })
        )

        const store = useLabAnswerHistoryStore()

        expect(store.submissions).toEqual([])
    })
})
