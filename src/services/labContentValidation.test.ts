import { describe, expect, it } from 'vitest'

import { validateLabContent } from './labContentValidation'

const manifest = (modules: unknown[]) => ({ json: { 'engineering-lab/manifest.json': { version: 1, modules } } as Record<string, unknown> })

const expression = (over: Record<string, unknown> = {}) => ({
    id: 'e1', english: 'There is a trade-off here', context: 'c', contextPersian: 'ک', meaningSource: 'authored',
    meanings: ['یک مبادله وجود دارد'], reviewed: true, examples: [{ english: 'x', persian: 'ی' }], ...over,
})

const lesson = (over: Record<string, unknown> = {}) => ({
    id: 'm1', teach: [expression()], check: [],
    produce: [{ id: 't1', kind: 'explain', prompt: 'p', promptPersian: 'پ', targetExpressions: ['There is a trade-off here'] }], apply: [], ...over,
})

const live = { id: 'm1', track: 'technical', title: 'T', titlePersian: 'عنوان', status: 'live', file: 'technical/m1.json' }
const codes = (content: ReturnType<typeof manifest>) => validateLabContent(content).map(i => i.code)

describe('validateLabContent', () => {
    it('is silent when no Lab content exists', () => {
        expect(validateLabContent({ json: {} })).toEqual([])
    })

    it('accepts planned modules without a file', () => {
        expect(codes(manifest([{ ...live, status: 'planned', file: undefined }]))).toEqual([])
    })

    it('accepts a valid live module', () => {
        const c = manifest([live]); c.json['engineering-lab/technical/m1.json'] = lesson()

        expect(codes(c)).toEqual([])
    })

    it('rejects unreviewed or non-Persian authored meanings', () => {
        const c = manifest([live]); c.json['engineering-lab/technical/m1.json'] = lesson({ teach: [expression({ reviewed: false }), expression({ id: 'e2', meanings: ['english only'] })] })

        expect(codes(c)).toEqual(expect.arrayContaining(['lab-meaning-unreviewed', 'lab-meaning-missing']))
    })

    it('forbids copying meanings onto library expressions', () => {
        const c = manifest([live]); c.json['engineering-lab/technical/m1.json'] = lesson({ teach: [expression({ meaningSource: 'library', libraryWord: 'bottleneck', meanings: ['x'] })] })

        expect(codes(c)).toContain('lab-library-copy')
    })

    it('requires teaching before testing and production tasks', () => {
        const c = manifest([live]); c.json['engineering-lab/technical/m1.json'] = lesson({ teach: [], produce: [] })

        expect(codes(c)).toEqual(expect.arrayContaining(['lab-teach-empty', 'lab-produce-empty']))
    })

    it('rejects tasks targeting untaught expressions and missing files', () => {
        const c = manifest([live, { ...live, id: 'm2', file: 'technical/none.json' }])
        c.json['engineering-lab/technical/m1.json'] = lesson({ produce: [{ id: 't', kind: 'explain', prompt: 'p', promptPersian: 'پ', targetExpressions: ['unknown phrase'] }] })

        expect(codes(c)).toEqual(expect.arrayContaining(['lab-task-target', 'lab-lesson-missing']))
    })

    it('requires concept facts', () => {
        const c = manifest([live]); c.json['engineering-lab/technical/m1.json'] = lesson({ concepts: [{ id: 'c1', term: 'index', facts: [] }] })

        expect(codes(c)).toContain('lab-concept-facts')
    })
})

describe('validateLabContent: scenarios', () => {
    const smanifest = (scenarios: unknown[]) => ({ json: { 'engineering-lab/scenarios/manifest.json': { version: 1, scenarios } } as Record<string, unknown> })

    const entry = { id: 'sc1', title: 'T', titlePersian: 'عنوان', status: 'live', file: 'sc1.json' }

    const scenario = (over: Record<string, unknown> = {}) => ({
        id: 'sc1', role: 'teammate', learnerRole: 'Engineer', situation: 'It is slow.', situationPersian: 'کند است.',
        concepts: [{ id: 'c1', term: 'index', facts: ['An index avoids a scan.'] }],
        steps: [{ id: 'st1', objective: 'Ask.', objectivePersian: 'بپرسید.', aiOpening: 'Hi.', expects: ['clarify'], maxTurns: 3, conceptIds: ['c1'] }],
        completionCriteria: 'done', ...over,
    })

    const codes = (c: ReturnType<typeof smanifest>) => validateLabContent(c).map(i => i.code)

    it('accepts a valid scenario', () => {
        const c = smanifest([entry]); c.json['engineering-lab/scenarios/sc1.json'] = scenario()

        expect(codes(c)).toEqual([])
    })

    it('is silent when no scenarios exist', () => {
        expect(validateLabContent({ json: {} })).toEqual([])
    })

    it('rejects an unknown role and a missing situation', () => {
        const c = smanifest([entry]); c.json['engineering-lab/scenarios/sc1.json'] = scenario({ role: 'wizard', situationPersian: '' })

        expect(codes(c)).toEqual(expect.arrayContaining(['lab-scenario-role', 'lab-scenario-situation']))
    })

    it('requires a turn limit, so a learner can never be stuck forever', () => {
        const c = smanifest([entry])
        c.json['engineering-lab/scenarios/sc1.json'] = scenario({ steps: [{ id: 'st1', objective: 'o', objectivePersian: 'ا', aiOpening: 'Hi.', expects: ['clarify'], maxTurns: 0 }] })

        expect(codes(c)).toContain('lab-step-max-turns')
    })

    it('rejects a step naming a concept the scenario never defines', () => {
        const c = smanifest([entry])
        c.json['engineering-lab/scenarios/sc1.json'] = scenario({ concepts: [], steps: [{ id: 'st1', objective: 'o', objectivePersian: 'ا', aiOpening: 'Hi.', expects: ['clarify'], maxTurns: 2, conceptIds: ['ghost'] }] })

        expect(codes(c)).toContain('lab-step-concept-unknown')
    })

    it('requires facts on a declared concept and a Persian hint', () => {
        const c = smanifest([entry])
        c.json['engineering-lab/scenarios/sc1.json'] = scenario({
            concepts: [{ id: 'c1', term: 'index', facts: [] }],
            steps: [{ id: 'st1', objective: 'o', objectivePersian: 'ا', aiOpening: 'Hi.', expects: ['clarify'], maxTurns: 2, hint: 'try this' }],
        })

        expect(codes(c)).toEqual(expect.arrayContaining(['lab-concept-facts', 'lab-step-hint-persian']))
    })

    it('rejects bad expectations, duplicate steps and a missing file', () => {
        const c = smanifest([entry, { ...entry, id: 'sc2', file: 'none.json' }])
        c.json['engineering-lab/scenarios/sc1.json'] = scenario({
            steps: [
                { id: 'st1', objective: 'o', objectivePersian: 'ا', aiOpening: 'Hi.', expects: ['vibes'], maxTurns: 2 },
                { id: 'st1', objective: 'o', objectivePersian: 'ا', aiOpening: 'Hi.', expects: [], maxTurns: 2 },
            ],
        })

        expect(codes(c)).toEqual(expect.arrayContaining(['lab-step-expects', 'lab-step-duplicate', 'lab-scenario-missing']))
    })
})

describe('validateLabContent: prompt challenges', () => {
    const pmanifest = (challenges: unknown[]) => ({ json: { 'engineering-lab/prompts/manifest.json': { version: 1, challenges } } as Record<string, unknown> })

    const entry = { id: 'c1', title: 'T', titlePersian: 'عنوان', level: 'foundation', status: 'live', file: 'c1.json' }

    const challenge = (over: Record<string, unknown> = {}) => ({
        id: 'c1', brief: 'Write a prompt.', briefPersian: 'یک دستور بنویسید.',
        context: ['Laravel 11.'], contextPersian: ['لاراول ۱۱.'],
        dimensions: ['goal', 'verification'],
        reference: { prompt: 'Add an endpoint…', notes: ['States the outcome first.'], notesPersian: ['نتیجه را اول بیان می‌کند.'] },
        ...over,
    })

    const codes = (c: ReturnType<typeof pmanifest>) => validateLabContent(c).map(i => i.code)

    it('accepts a valid challenge', () => {
        const c = pmanifest([entry]); c.json['engineering-lab/prompts/c1.json'] = challenge()

        expect(codes(c)).toEqual([])
    })

    it('requires the reference prompt a live challenge promises the learner', () => {
        const c = pmanifest([entry]); c.json['engineering-lab/prompts/c1.json'] = challenge({ reference: { prompt: '', notes: [], notesPersian: [] } })

        expect(codes(c)).toContain('prompt-reference-missing')
    })

    it('requires reference notes, so revealing explains rather than just displays', () => {
        const c = pmanifest([entry])
        c.json['engineering-lab/prompts/c1.json'] = challenge({ reference: { prompt: 'Do the thing.', notes: [], notesPersian: [] } })

        expect(codes(c)).toContain('prompt-reference-notes')
    })

    it('rejects a dimension the evaluator would silently drop', () => {
        const c = pmanifest([entry]); c.json['engineering-lab/prompts/c1.json'] = challenge({ dimensions: ['goal', 'vibes'] })

        expect(codes(c)).toContain('prompt-dimension-unknown')
    })

    it('requires a Persian line for every context fact', () => {
        const c = pmanifest([entry])
        c.json['engineering-lab/prompts/c1.json'] = challenge({ context: ['a', 'b'], contextPersian: ['الف'] })

        expect(codes(c)).toContain('prompt-context-persian')
    })

    it('rejects a bad level, a duplicate id and a missing file', () => {
        const c = pmanifest([{ ...entry, level: 'wizard' }, { ...entry, file: 'gone.json' }])
        c.json['engineering-lab/prompts/c1.json'] = challenge()

        expect(codes(c)).toEqual(expect.arrayContaining(['prompt-challenge-level', 'prompt-challenge-duplicate', 'prompt-challenge-missing']))
    })

    it('checks the ladder tiers when a ladder is present', () => {
        const c = pmanifest([entry])
        c.json['engineering-lab/prompts/c1.json'] = challenge({
            ladder: [
                { tier: 'vague', prompt: 'do it', gap: 'no detail', gapPersian: 'بدون جزئیات' },
                { tier: 'vague', prompt: 'do it', gap: 'x', gapPersian: '' },
                { tier: 'telepathy', prompt: 'p', gap: 'g', gapPersian: 'گ' },
            ],
        })

        expect(codes(c)).toEqual(expect.arrayContaining(['prompt-ladder-duplicate', 'prompt-ladder-gap-persian', 'prompt-ladder-tier']))
    })

    it('is silent when no prompt challenges exist', () => {
        expect(validateLabContent({ json: {} })).toEqual([])
    })
})
