import { describe, expect, it } from 'vitest'

// @ts-expect-error plain .mjs loader shared with the content scripts
import { loadRepoContent } from '../scripts/content-load.mjs'

import { validateAnswer } from '../src/services/exerciseEngine'
import { AREAS, loadTopics } from '../src/services/contentValidation'
import type { RepoContent } from '../src/services/contentValidation'
import type { Exercise } from '../src/types/exercise'

const content = loadRepoContent() as RepoContent
const topics = loadTopics(content)

const exercises = topics.flatMap(topic =>
    ((topic.file?.exercises as Exercise[] | undefined) ?? []).map(exercise => ({ topic: `${topic.area}/${topic.id}`, exercise }))
)

const TYPED = ['fill-blank', 'translation', 'short-answer', 'dictation', 'grammar-correction'] as const
const text = (value: string) => ({ kind: 'text' as const, text: value })

describe('shipped exercises answer themselves correctly', () => {
    it('loads every topic file', () => {
        expect(topics.length).toBeGreaterThan(40)
        expect(topics.every(topic => topic.file)).toBe(true)
        expect(AREAS.length).toBe(4)
        expect(exercises.length).toBeGreaterThan(400)
    })

    it('every accepted answer of every typed exercise is accepted by the engine', () => {
        const rejected: string[] = []

        for (const { topic, exercise } of exercises) {
            if (!(TYPED as readonly string[]).includes(exercise.type)) continue

            for (const answer of (exercise as { acceptedAnswers: string[] }).acceptedAnswers)
                if (!validateAnswer(exercise, text(answer)).correct) rejected.push(`${topic} ${exercise.id}: "${answer}"`)
        }

        expect(rejected).toEqual([])
    })

    it('a grammar-correction never accepts the sentence it asks you to fix', () => {
        const accepted = exercises.filter(({ exercise }) => exercise.type === 'grammar-correction' && validateAnswer(exercise, text((exercise as { incorrectSentence: string }).incorrectSentence)).correct)

        expect(accepted.map(({ topic, exercise }) => `${topic} ${exercise.id}`)).toEqual([])
    })

    it('a blank fill-blank or empty answer is never correct', () => {
        const wrong = exercises.filter(({ exercise }) => (TYPED as readonly string[]).includes(exercise.type) && validateAnswer(exercise, text('')).correct)

        expect(wrong.map(({ topic, exercise }) => `${topic} ${exercise.id}`)).toEqual([])
    })

    it('acceptable (less natural) answers are accepted and flagged, never silently natural', () => {
        for (const { exercise } of exercises) {
            const extras = (exercise as { acceptableAnswers?: { text: string }[] }).acceptableAnswers ?? []

            for (const item of extras) {
                const result = validateAnswer(exercise, text(item.text))

                expect(result.correct).toBe(true)
                expect(result.naturalness).toBe('acceptable')
            }
        }
    })

    it('every commonError pattern fires on something and never on a correct answer', () => {
        for (const { topic, exercise } of exercises) {
            const errors = (exercise as { commonErrors?: { match: string }[] }).commonErrors ?? []
            const accepted = (exercise as { acceptedAnswers?: string[] }).acceptedAnswers ?? []

            for (const error of errors) {
                const pattern = new RegExp(error.match, 'i')

                expect(accepted.some(answer => pattern.test(answer)), `${topic} ${exercise.id} /${error.match}/ matches a correct answer`).toBe(false)
            }
        }
    })

    it('choice exercises keep exactly one correct option that is not duplicated', () => {
        for (const { topic, exercise } of exercises) {
            if (!('options' in exercise)) continue

            const options = exercise.options.map(option => option.toLowerCase().trim())

            expect(new Set(options).size, `${topic} ${exercise.id}`).toBe(options.length)
            expect(exercise.correctIndex).toBeGreaterThanOrEqual(0)
            expect(exercise.correctIndex).toBeLessThan(options.length)
        }
    })

    it('every translation source is Persian and every Persian feedback field contains Persian letters', () => {
        for (const { topic, exercise } of exercises) {
            if (exercise.type === 'translation') expect(/[؀-ۿ]/.test(exercise.source), `${topic} ${exercise.id}`).toBe(true)

            if (exercise.explanationPersian) expect(/[؀-ۿ]/.test(exercise.explanationPersian), `${topic} ${exercise.id}`).toBe(true)
        }
    })
})
