import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

import { validateLabContent } from '../src/services/labContentValidation'

const root = 'public/data/engineering-lab'
const read = (path: string) => JSON.parse(readFileSync(`${root}/${path}`, 'utf8'))

describe('shipped Engineering Lab content', () => {
    const manifest = read('manifest.json')

    it('is learner-visible: every module shipped live once its Persian meanings were reviewed', () => {
        for (const module of manifest.modules) expect(module.status, module.id).toBe('live')
    })

    it('is structurally valid: no pending review left', () => {
        const json: Record<string, unknown> = { 'engineering-lab/manifest.json': manifest }

        for (const module of manifest.modules) json[`engineering-lab/${module.file}`] = read(module.file)

        expect(validateLabContent({ json })).toEqual([])
    })

    it('keeps every authored meaning on every expression and teaches before testing', () => {
        for (const module of manifest.modules) {
            const lesson = read(module.file)

            expect(lesson.teach.length).toBeGreaterThanOrEqual(6)
            expect(lesson.check.length).toBeGreaterThan(0)

            for (const expression of lesson.teach) expect(expression.meanings.length).toBeGreaterThan(0)
        }
    })
})

describe('shipped Engineering Lab scenarios', () => {
    const manifest = JSON.parse(readFileSync(`${root}/scenarios/manifest.json`, 'utf8'))
    const live = manifest.scenarios.filter((entry: { status: string; file?: string }) => entry.status === 'live' && !!entry.file)
    const sims = live.filter((entry: { kind?: string }) => (entry.kind ?? 'simulation') === 'simulation')

    it('is structurally valid', () => {
        const json: Record<string, unknown> = { 'engineering-lab/scenarios/manifest.json': manifest }

        for (const entry of live) json[`engineering-lab/scenarios/${entry.file}`] = read(`scenarios/${entry.file}`)

        expect(validateLabContent({ json })).toEqual([])
    })

    it('covers the five briefed situations, each with reachable steps', () => {
        expect(sims.map((s: { id: string }) => s.id).sort()).toEqual([
            'agent-instruction', 'api-incident', 'architecture-debate', 'code-review', 'incident-comms',
        ])

        for (const entry of sims) {
            const scenario = read(`scenarios/${entry.file}`)

            expect(scenario.steps.length, entry.id).toBeGreaterThanOrEqual(3)

            for (const step of scenario.steps) expect(step.maxTurns, `${entry.id}/${step.id}`).toBeGreaterThanOrEqual(1)
        }
    })

    it('judges technical accuracy only where author-verified facts exist', () => {
        for (const entry of live) {
            const scenario = read(`scenarios/${entry.file}`)
            const ids = new Set((scenario.concepts ?? []).map((c: { id: string }) => c.id))

            for (const step of scenario.steps) {
                for (const id of step.conceptIds ?? []) {
                    expect(ids.has(id), `${entry.id}/${step.id}`).toBe(true)

                    const concept = scenario.concepts.find((c: { id: string }) => c.id === id)

                    expect(concept.facts.length, `${entry.id}/${id}`).toBeGreaterThan(0)
                }
            }
        }
    })

    it('the multi-audience scenario explains the same facts to different audiences', () => {
        const scenario = read('scenarios/incident-comms.json')
        const audiences = scenario.steps.map((step: { audience?: string }) => step.audience).filter(Boolean)

        expect(audiences.length).toBe(4)
        expect(new Set(audiences).size).toBe(4)
    })
})

describe('shipped Prompt Workshop challenges', () => {
    const manifest = JSON.parse(readFileSync(`${root}/prompts/manifest.json`, 'utf8'))

    it('is structurally valid', () => {
        const json: Record<string, unknown> = { 'engineering-lab/prompts/manifest.json': manifest }

        for (const entry of manifest.challenges) json[`engineering-lab/prompts/${entry.file}`] = read(`prompts/${entry.file}`)

        expect(validateLabContent({ json })).toEqual([])
    })

    it('ships the four briefed challenges across the difficulty ladder', () => {
        expect(manifest.challenges.map((c: { id: string }) => c.id).sort()).toEqual([
            'failing-test', 'laravel-endpoint', 'safe-refactor', 'slow-query',
        ])

        expect(new Set(manifest.challenges.map((c: { level: string }) => c.level))).toEqual(new Set(['foundation', 'practitioner']))
    })

    it('every reference prompt has one reason per note, in both languages', () => {
        for (const entry of manifest.challenges) {
            const challenge = read(`prompts/${entry.file}`)

            expect(challenge.reference.notes.length, entry.id).toBeGreaterThanOrEqual(4)
            expect(challenge.reference.notesPersian.length, entry.id).toBe(challenge.reference.notes.length)
        }
    })

    it('the foundation challenge shows the full vague → agent-workflow ladder', () => {
        const challenge = read('prompts/laravel-endpoint.json')

        expect(challenge.ladder.map((rung: { tier: string }) => rung.tier)).toEqual([
            'vague', 'structured', 'context-rich', 'specified', 'agent-workflow',
        ])
    })

    it('never asks for a dimension the gateway does not judge', () => {
        const known = new Set(['goal', 'context', 'specificity', 'constraints', 'acceptance', 'scope', 'format', 'examples', 'edge-cases', 'verification'])

        for (const entry of manifest.challenges) {
            for (const id of read(`prompts/${entry.file}`).dimensions) expect(known.has(id), `${entry.id}/${id}`).toBe(true)
        }
    })
})

describe('shipped Track C interviews', () => {
    const manifest = JSON.parse(readFileSync(`${root}/scenarios/manifest.json`, 'utf8'))
    const interviews = manifest.scenarios.filter((entry: { kind?: string }) => entry.kind === 'interview')

    it('registers all fourteen interview types, every one now written and live', () => {
        expect(interviews.length).toBe(14)

        const liveOnes = interviews.filter((entry: { status: string }) => entry.status === 'live')

        expect(liveOnes.map((entry: { id: string }) => entry.id).sort()).toEqual([
            'interview-algorithms', 'interview-api-engineer', 'interview-architect', 'interview-behavioral',
            'interview-database', 'interview-frontend', 'interview-junior-backend', 'interview-laravel',
            'interview-mid-backend', 'interview-php-backend', 'interview-problem-solving', 'interview-remote',
            'interview-senior-backend', 'interview-system-design',
        ])
    })

    it('never points a planned interview at a file, so none is reachable', () => {
        for (const entry of interviews.filter((item: { status: string }) => item.status !== 'live')) {
            expect(entry.file, entry.id).toBeUndefined()
        }
    })

    it('the live interview runs the full ladder and evidences trade-off ability', () => {
        const interview = read('scenarios/interviews/senior-backend.json')

        expect(interview.role).toBe('interviewer')
        expect(interview.steps.map((step: { id: string }) => step.id)).toEqual(['question', 'follow-up', 'clarify', 'challenge', 'tradeoff'])

        const expectations = new Set(interview.steps.flatMap((step: { expects: string[] }) => step.expects))

        expect(expectations.has('clarify')).toBe(true)
        expect(expectations.has('respond-objection')).toBe(true)
        expect(expectations.has('compare')).toBe(true)

        /* The trade-off step must have facts, or trade-off ability is never judged. */
        const tradeoff = interview.steps.find((step: { id: string }) => step.id === 'tradeoff')
        const concept = interview.concepts.find((item: { id: string }) => item.id === tradeoff.conceptIds[0])

        expect(concept.facts.length).toBeGreaterThan(0)
    })
})

describe('shipped Daily Engineering Challenge pool', () => {
    const manifest = JSON.parse(readFileSync(`${root}/daily/manifest.json`, 'utf8'))

    it('is structurally valid', () => {
        const json: Record<string, unknown> = { 'engineering-lab/daily/manifest.json': manifest }

        for (const entry of manifest.items) json[`engineering-lab/daily/${entry.file}`] = read(`daily/${entry.file}`)

        expect(validateLabContent({ json })).toEqual([])
    })

    it('ships at least two items of every briefed kind', () => {
        const counts = new Map<string, number>()

        for (const entry of manifest.items) counts.set(entry.kind, (counts.get(entry.kind) ?? 0) + 1)

        expect([...counts.keys()].sort()).toEqual([
            'answer-question', 'compare-choices', 'explain-bug', 'explain-concept', 'improve-prompt', 'review-snippet', 'slack-message',
        ])

        for (const [kind, count] of counts) expect(count, kind).toBeGreaterThanOrEqual(2)
        expect(manifest.items.length).toBeGreaterThanOrEqual(14)
    })

    it('every item fits the five-to-fifteen minute promise', () => {
        for (const entry of manifest.items) {
            expect(entry.estimatedMinutes, entry.id).toBeGreaterThanOrEqual(5)
            expect(entry.estimatedMinutes, entry.id).toBeLessThanOrEqual(15)
        }
    })

    it('every item carries what its evaluator needs to judge it at all', () => {
        for (const entry of manifest.items) {
            const item = read(`daily/${entry.file}`)

            if (item.kind === 'improve-prompt') {
                expect(item.challengeId, entry.id).toBeTruthy()
                continue
            }

            const judgeable = !!item.concept?.facts?.length || !!item.audience

            expect(judgeable, entry.id).toBe(true)
        }
    })

    it('points every improve-prompt item at a workshop challenge that exists', () => {
        const challenges = new Set(
            JSON.parse(readFileSync(`${root}/prompts/manifest.json`, 'utf8')).challenges.map((entry: { id: string }) => entry.id),
        )

        for (const entry of manifest.items.filter((item: { kind: string }) => item.kind === 'improve-prompt')) {
            expect(challenges.has(read(`daily/${entry.file}`).challengeId), entry.id).toBe(true)
        }
    })
})
