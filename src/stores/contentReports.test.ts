import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { useContentReportsStore } from './contentReports'
import { useLearningEvidenceStore } from './learningEvidence'
import { usePerformanceStore } from './performance'

function baseInput(overrides: Partial<Parameters<ReturnType<typeof useContentReportsStore>['submit']>[0]> = {}) {
    return {
        category: 'meaning' as const,
        description: 'The meaning shown does not match the example sentence.',
        route: '/learn/word/mountain',
        contentId: 'mountain',
        contentLabel: 'mountain',
        contentContext: 'vocabulary',
        ...overrides,
    }
}

beforeEach(() => {
    setActivePinia(createPinia())
    localStorage.clear()
})

describe('contentReports store', () => {
    it('records a report with content and route context', () => {
        const store = useContentReportsStore()

        const result = store.submit(baseInput())

        expect(result).toBe('submitted')
        expect(store.reports).toHaveLength(1)
        expect(store.reports[0]).toMatchObject({
            category: 'meaning',
            contentId: 'mountain',
            route: '/learn/word/mountain',
        })
    })

    it('treats the same content+category reported again soon after as a duplicate', () => {
        const store = useContentReportsStore()

        store.submit(baseInput())
        const second = store.submit(baseInput({ description: 'different text, same issue' }))

        expect(second).toBe('duplicate')
        expect(store.reports).toHaveLength(1)
    })

    it('allows reporting the same content under a different category', () => {
        const store = useContentReportsStore()

        store.submit(baseInput({ category: 'meaning' }))
        store.submit(baseInput({ category: 'translation' }))

        expect(store.reports).toHaveLength(2)
    })

    it('allows reporting the same content+category again once the duplicate window has passed', () => {
        vi.useFakeTimers()
        const store = useContentReportsStore()

        store.submit(baseInput())
        vi.advanceTimersByTime(24 * 60 * 60 * 1000 + 1)
        const second = store.submit(baseInput())

        expect(second).toBe('submitted')
        expect(store.reports).toHaveLength(2)
        vi.useRealTimers()
    })

    it('persists across store instances', () => {
        const first = useContentReportsStore()
        first.submit(baseInput())

        setActivePinia(createPinia())
        const second = useContentReportsStore()

        expect(second.reports).toHaveLength(1)
    })

    it('clear empties stored reports', () => {
        const store = useContentReportsStore()
        store.submit(baseInput())

        store.clear()

        expect(store.reports).toHaveLength(0)
    })

    it('accepts the Engineering Lab / Conversation Tutor categories', () => {
        const store = useContentReportsStore()

        store.submit(baseInput({ category: 'vocabulary', contentId: 'lab-answer:db-index/explain' }))
        store.submit(baseInput({ category: 'technical', contentId: 'lab-answer:db-index/explain' }))
        store.submit(baseInput({ category: 'unnatural', contentId: 'conversation-turn:abc' }))

        expect(store.reports.map(r => r.category)).toEqual(['vocabulary', 'technical', 'unnatural'])
    })

    it('never touches the evidence ledger or performance log — reports stay separate from learning scores', () => {
        const ledger = useLearningEvidenceStore()
        const performance = usePerformanceStore()
        const store = useContentReportsStore()

        store.submit(baseInput({ category: 'technical', contentId: 'lab-answer:db-index/explain' }))

        expect(Object.keys(ledger.items)).toHaveLength(0)
        expect(performance.events).toHaveLength(0)
    })
})
