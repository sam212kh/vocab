import { describe, expect, it } from 'vitest'

import {
    attemptProgress,
    dimensionsFor,
    emptyAttempt,
    evidenceForPromptAttempt,
    promptDimensionKeys,
    recordSubmission,
    referenceUnlocked,
    reveal,
} from './promptWorkshop'

import type { PromptDimensionResult, PromptDimensionVerdict } from '../types/promptWorkshop'

const dim = (id: string, verdict: PromptDimensionVerdict): PromptDimensionResult =>
    ({ id: id as PromptDimensionResult['id'], verdict, quote: verdict === 'met' ? 'some words' : '', why: '', whyPersian: '' })

describe('the write-first lock', () => {
    it('keeps the reference prompt locked until the learner has submitted', () => {
        const attempt = emptyAttempt('laravel-endpoint')

        expect(referenceUnlocked(attempt)).toBe(false)
        expect(referenceUnlocked(null)).toBe(false)

        /* A draft is not a submission: typing without sending must not unlock it. */
        expect(referenceUnlocked({ ...attempt, draft: 'half an idea' })).toBe(false)

        expect(referenceUnlocked(recordSubmission(attempt, 'my prompt', 1))).toBe(true)
    })

    it('ignores an empty submission', () => {
        const attempt = recordSubmission(emptyAttempt('c'), '   ', 1)

        expect(attempt.submissions).toEqual([])
        expect(referenceUnlocked(attempt)).toBe(false)
    })

    it('clears the draft on submit and keeps every attempt in order', () => {
        let attempt = recordSubmission({ ...emptyAttempt('c'), draft: 'first' }, 'first', 1)

        attempt = recordSubmission(attempt, 'second', 2)

        expect(attempt.draft).toBe('')
        expect(attempt.submissions.map(item => item.text)).toEqual(['first', 'second'])
    })

    it('cannot be revealed before submitting, and cannot be un-revealed after', () => {
        const fresh = emptyAttempt('c')

        expect(reveal(fresh, 10).revealedAt).toBeNull()

        const submitted = reveal(recordSubmission(fresh, 'mine', 1), 10)

        expect(submitted.revealedAt).toBe(10)
        /* Revealing twice keeps the FIRST time: the learner cannot rewind having seen it. */
        expect(reveal(submitted, 99).revealedAt).toBe(10)
    })
})

describe('dimensionsFor', () => {
    it('keeps only dimensions the app knows, in the challenge\'s order', () => {
        expect(dimensionsFor({ dimensions: ['goal', 'vibes', 'verification'] as never })).toEqual(['goal', 'verification'])
    })
})

describe('evidenceForPromptAttempt', () => {
    const base = { challengeId: 'laravel-endpoint', afterReveal: false, at: 5 }

    it('writes one item per judged dimension, so prompt skill is a profile not a score', () => {
        const { evidence } = evidenceForPromptAttempt({
            ...base,
            evaluation: { dimensions: [dim('goal', 'met'), dim('constraints', 'partly'), dim('verification', 'missing')] },
        })

        expect(evidence.map(item => item.key)).toEqual([
            'objective:prompt-workshop/laravel-endpoint#goal',
            'objective:prompt-workshop/laravel-endpoint#constraints',
            'objective:prompt-workshop/laravel-endpoint#verification',
        ])
        expect(evidence.map(item => item.ok)).toEqual([true, false, false])
        expect(evidence.every(item => item.mode === 'production')).toBe(true)
    })

    it('writes nothing at all for a dimension it could not judge', () => {
        const { evidence } = evidenceForPromptAttempt({
            ...base,
            evaluation: { dimensions: [dim('goal', 'cannot-judge'), dim('scope', 'met')] },
        })

        expect(evidence.map(item => item.key)).toEqual(['objective:prompt-workshop/laravel-endpoint#scope'])
    })

    it('records nothing as independent once the reference prompt has been seen', () => {
        const seen = evidenceForPromptAttempt({ ...base, afterReveal: true, evaluation: { dimensions: [dim('goal', 'met')] } })
        const unseen = evidenceForPromptAttempt({ ...base, evaluation: { dimensions: [dim('goal', 'met')] } })

        expect(seen.evidence[0].independent).toBe(false)
        expect(unseen.evidence[0].independent).toBe(true)
        /* Both are still recorded: practice after looking is practice, it just does not count. */
        expect(seen.evidence).toHaveLength(1)
    })

    it('logs writing performance only when something was actually judged', () => {
        const judged = evidenceForPromptAttempt({ ...base, evaluation: { dimensions: [dim('goal', 'met')] } })
        const unjudged = evidenceForPromptAttempt({ ...base, evaluation: { dimensions: [dim('goal', 'cannot-judge')] } })

        expect(judged.performance).toHaveLength(1)
        expect(judged.performance[0].skill).toBe('writing')
        expect(unjudged.performance).toEqual([])
    })

    it('counts a partly-met requirement as not met', () => {
        const { performance } = evidenceForPromptAttempt({
            ...base,
            evaluation: { dimensions: [dim('goal', 'met'), dim('scope', 'partly')] },
        })

        expect(performance[0].result).toBe('incorrect')
    })
})

describe('attemptProgress', () => {
    it('separates what was judged from what was met', () => {
        const progress = attemptProgress([dim('goal', 'met'), dim('scope', 'partly'), dim('format', 'cannot-judge')], 2)

        expect(progress).toEqual({ attempts: 2, asked: 3, judged: 2, met: 1 })
    })
})

describe('promptDimensionKeys', () => {
    it('spans every challenge the learner has attempted', () => {
        expect(promptDimensionKeys(['a', 'b'], ['goal'])).toEqual([
            'objective:prompt-workshop/a#goal',
            'objective:prompt-workshop/b#goal',
        ])
    })
})

describe('trusting the gateway response', () => {
    it('ignores a dimension id the app does not know', () => {
        const { evidence } = evidenceForPromptAttempt({
            challengeId: 'c',
            afterReveal: false,
            evaluation: { dimensions: [{ id: 'vibes', verdict: 'met' }, { id: 'goal', verdict: 'met' }] },
        })

        expect(evidence.map(item => item.key)).toEqual(['objective:prompt-workshop/c#goal'])
    })
})
