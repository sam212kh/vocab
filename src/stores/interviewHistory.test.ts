import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it } from 'vitest'

import { useInterviewHistoryStore } from './interviewHistory'

beforeEach(() => {
    setActivePinia(createPinia())
    localStorage.clear()
})

describe('interviewHistory store', () => {
    it('records whether the example answer was shown before this attempt (Stage 8.1 §7)', () => {
        const store = useInterviewHistoryStore()

        const independent = store.addAttempt({
            questionId: 'q1',
            question: 'Tell me about yourself.',
            answer: 'I am a developer.',
            answerMode: 'text',
            mockSessionId: null,
            assistance: 'independent',
        })
        const assisted = store.addAttempt({
            questionId: 'q1',
            question: 'Tell me about yourself.',
            answer: 'I am a developer with 5 years experience.',
            answerMode: 'text',
            mockSessionId: null,
            assistance: 'model',
        })

        expect(independent.assistance).toBe('independent')
        expect(assisted.assistance).toBe('model')
    })

    it('always records mock-interview turns as independent, since no model-answer toggle exists there', () => {
        const store = useInterviewHistoryStore()

        const attempt = store.addAttempt({
            questionId: 'mock-session-1',
            question: 'Why do you want this role?',
            answer: 'Because I enjoy the work.',
            answerMode: 'voice',
            mockSessionId: 'session-1',
            assistance: 'independent',
        })

        expect(attempt.assistance).toBe('independent')
    })

    it('migrates a pre-existing stored record with no assistance field to unknown rather than fabricating independent', () => {
        localStorage.setItem(
            'english-upgrade-interview-history',
            JSON.stringify({
                __version: 1,
                data: [
                    {
                        id: 'att-legacy-1',
                        questionId: 'q1',
                        question: 'Tell me about yourself.',
                        answer: 'I am a developer.',
                        answerMode: 'text',
                        mockSessionId: null,
                        evaluation: null,
                        createdAt: 1,
                    },
                ],
            })
        )

        const store = useInterviewHistoryStore()

        expect(store.attempts).toHaveLength(1)
        expect(store.attempts[0].assistance).toBe('unknown')
    })
})
