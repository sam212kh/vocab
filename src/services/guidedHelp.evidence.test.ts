import { describe, expect, it } from 'vitest'

import { evidenceFromExercise } from './evidenceBridge'
import { evidenceForLabAnswer, noAnswerEvidenceForLabTask } from './labEvidence'
import { nextAssistance, deriveRecoveryQueue } from './weaknessRecovery'
import { helpCategory, summarizeItem, emptyCounts, emptyHelpTally } from './evidenceEngine'

import type { EvidenceEntry, EvidenceMode, ItemEvidence } from '../types/evidence'
import type { Exercise, TranslationExercise, SentenceConstructionExercise } from '../types/exercise'

const DAY = 24 * 60 * 60 * 1000
const NOW = 100 * DAY

function entry(mode: EvidenceMode, ok: boolean | null, over: Partial<EvidenceEntry> = {}): EvidenceEntry {
    return { t: NOW, mode, ok, independent: true, verified: true, ...over }
}

function item(entries: EvidenceEntry[], key = 'lex:test'): ItemEvidence {
    const counts = emptyCounts()

    return { key, kind: 'expression', firstSeenAt: NOW, lastAt: NOW, counts, exposures: 0, entries }
}

const TRANSLATION: TranslationExercise = {
    id: 't1', type: 'translation', skill: 'vocabulary', source: 'من یک چای می‌خواهم.', sourceLang: 'fa', acceptedAnswers: ['I would like a tea.'], targets: ['I would like'],
}
const CONSTRUCTION: SentenceConstructionExercise = {
    id: 'c1', type: 'sentence-construction', skill: 'writing', prompt: 'Order a meal.', acceptedAnswers: ["I'll have the chicken."], targets: ["I'll have"],
}

describe('help evidence: the five categories are tracked separately', () => {
    it('an independent correct answer is independent mastery', () => {
        expect(helpCategory(entry('recall', true))).toBe('independent-correct')
    })

    it('a wrong answer is "incorrect"', () => {
        expect(helpCategory(entry('recall', false))).toBe('incorrect')
    })

    it('"I don\'t know" is a no-answer — never counted as a normal wrong answer', () => {
        expect(helpCategory(entry('recall', false, { q: 'no-answer' }))).toBe('no-answer')
        expect(helpCategory(entry('recall', false, { q: 'no-answer' }))).not.toBe('incorrect')
    })

    it('hint-assisted and model-assisted answers are kept apart', () => {
        expect(helpCategory(entry('production', true, { independent: false, assistance: 'hint' }))).toBe('hint-assisted')
        expect(helpCategory(entry('production', true, { independent: false, assistance: 'model' }))).toBe('model-assisted')
    })

    it('viewing is not a category', () => {
        expect(helpCategory(entry('view', null))).toBeNull()
    })
})

describe('help evidence: an assisted answer is never independent mastery', () => {
    const CONTEXT = { topicKey: 'grammar/ordering', at: NOW }

    it('an exercise answered after a hint is recorded as non-independent', () => {
        const [lex] = evidenceFromExercise(TRANSLATION, { correct: true, hintUsed: true, assistance: 'hint' }, CONTEXT)

        expect(lex.independent).toBe(false)
        expect(lex.assistance).toBe('hint')
        expect(lex.ok).toBe(true)
    })

    it('an exercise answered after "show an example" is recorded as model-assisted', () => {
        const [lex] = evidenceFromExercise(TRANSLATION, { correct: true, hintUsed: true, assistance: 'model' }, CONTEXT)

        expect(lex.independent).toBe(false)
        expect(lex.assistance).toBe('model')
    })

    it('with no help the answer stays independent', () => {
        const [lex] = evidenceFromExercise(TRANSLATION, { correct: true }, CONTEXT)

        expect(lex.independent).toBe(true)
        expect(lex).not.toHaveProperty('assistance')
    })

    it('"I don\'t know" is a verified no-answer: it is not a wrong answer and not mastery', () => {
        const [lex] = evidenceFromExercise(CONSTRUCTION, { correct: false, noAnswer: true }, CONTEXT)

        expect(lex.ok).toBe(false)
        expect(lex.q).toBe('no-answer')
        expect(lex.independent).toBe(true)
        /* Verified even though it was not machine-judged: nothing was produced, and that is a fact. */
        expect(lex.verified).toBe(true)
    })

    it('a no-answer produces NO credit anywhere', () => {
        const inputs = evidenceFromExercise(CONSTRUCTION, { correct: false, noAnswer: true }, CONTEXT)

        expect(inputs.length).toBeGreaterThan(0)
        expect(inputs.every(input => input.ok === false && input.q === 'no-answer')).toBe(true)
    })
})

describe('help evidence: the lifetime tally survives the entry cap and never counts help as mastery', () => {
    it('tallies each category separately from the capped entries', () => {
        const summary = summarizeItem(item([
            entry('recall', true),
            entry('recall', false),
            entry('recall', false, { q: 'no-answer' }),
            entry('production', true, { independent: false, assistance: 'hint' }),
            entry('production', true, { independent: false, assistance: 'model' }),
        ]), NOW)

        expect(summary.help).toEqual({ ...emptyHelpTally(), independentCorrect: 1, incorrect: 1, noAnswer: 1, hintAssisted: 1, modelAssisted: 1 })
        /* Only the one independent success counts toward mastery. */
        expect(summary.independentSuccesses).toBe(1)
        expect(summary.assistedSuccesses).toBe(2)
    })

    it('an item helped repeatedly still has zero independent mastery', () => {
        const summary = summarizeItem(item([
            entry('production', true, { independent: false, assistance: 'model' }),
            entry('production', true, { independent: false, assistance: 'model' }),
            entry('production', true, { independent: false, assistance: 'hint' }),
        ]), NOW)

        expect(summary.independentSuccesses).toBe(0)
        expect(summary.ladderStage).toBe('exposed')
        expect(summary.strength).toBe('insufficient')
    })
})

describe('lab: "I don\'t know" records a no-answer, not a judgement', () => {
    it('invents no technical verdict and no language judgement', () => {
        const evidence = noAnswerEvidenceForLabTask({
            moduleKey: 'engineering-lab/daily/d1', objectiveId: 'explain-concept', ctx: 'daily:d1', level: 'application', inputMethod: 'text', independent: true, expressions: ['trade-off'],
        })

        expect(evidence.length).toBe(2)
        expect(evidence.every(entry => entry.ok === false && entry.q === 'no-answer' && entry.independent && entry.verified)).toBe(true)
        /* Nothing is claimed about the concept: there is no 'concept:' item because nothing was said. */
        expect(evidence.some(entry => entry.kind === 'concept')).toBe(false)
    })

    it('a lab answer given after help is non-independent and carries the kind of help', () => {
        const { evidence } = evidenceForLabAnswer({
            moduleKey: 'm', objectiveId: 'o', ctx: 'c', level: 'production', inputMethod: 'text',
            independent: false, verified: true, assistance: 'model',
            outcome: { technical: 'correct', languageIssues: 0, communicationMet: true, conceptId: 'race-condition' },
        })

        expect(evidence.length).toBeGreaterThan(0)
        expect(evidence.every(entry => entry.independent === false && entry.assistance === 'model')).toBe(true)
    })
})

describe('adaptive repetition: help is reduced as the learner improves', () => {
    const base = { help: emptyHelpTally() }

    it('with no independent success the full model answer is offered first', () => {
        expect(nextAssistance({ independentSuccesses: 0, help: { ...emptyHelpTally() } })).toBe('model')
    })

    it('once the model answer has been taught, repeated "I don\'t know" steps down to a hint', () => {
        expect(nextAssistance({ independentSuccesses: 0, help: { ...emptyHelpTally(), modelAssisted: 1, noAnswer: 2 } })).toBe('hint')
    })

    it('one independent success → hint only', () => {
        expect(nextAssistance({ independentSuccesses: 1, help: { ...emptyHelpTally(), modelAssisted: 1 } })).toBe('hint')
    })

    it('two independent successes → no help is pushed', () => {
        expect(nextAssistance({ independentSuccesses: 2, help: base.help })).toBe('none')
    })
})

describe('adaptive repetition: "I don\'t know" enters the recovery queue', () => {
    const summarize = (entries: EvidenceEntry[]) => summarizeItem(item(entries, 'lex:order'), NOW)

    it('an item the learner could not answer is an active weakness', () => {
        const queue = deriveRecoveryQueue({ summaries: [summarize([entry('recall', false, { q: 'no-answer' })])], now: NOW })

        expect(queue.active).toHaveLength(1)
        expect(queue.active[0].noAnswers).toBe(1)
        expect(queue.active[0].assistance).toBe('model')
    })

    it('an item only ever answered with help stays in the queue until it is answered independently', () => {
        const helped = deriveRecoveryQueue({ summaries: [summarize([entry('recall', true, { independent: false, assistance: 'model' })])], now: NOW })
        expect(helped.active).toHaveLength(1)
        expect(helped.active[0].independentSuccesses).toBe(0)

        const mastered = deriveRecoveryQueue({ summaries: [summarize([
            entry('recall', true, { t: NOW - 20 * DAY }),
            entry('recall', true, { t: NOW - 14 * DAY }),
            entry('recall', true, { t: NOW - 7 * DAY }),
            entry('recall', true, { t: NOW - 2 * DAY }),
        ])], now: NOW })
        expect(mastered.active).toHaveLength(0)
        expect(mastered.counts.mastered).toBe(1)
    })

    it('a no-answer is a stronger signal than a near-miss, so it is scheduled sooner', () => {
        const nearMiss = deriveRecoveryQueue({ summaries: [summarize([entry('recall', false)])], now: NOW }).active[0].priority
        const blank = deriveRecoveryQueue({ summaries: [summarize([entry('recall', false, { q: 'no-answer' })])], now: NOW }).active[0].priority

        expect(blank).toBeGreaterThan(nearMiss)
    })
})
