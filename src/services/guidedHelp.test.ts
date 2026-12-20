import { describe, expect, it } from 'vitest'

import { assistanceFor, buildHelpRequest, helpView, isModelAnswerHelp, requestHelp } from './guidedHelp'

import type { HelpRequester } from './guidedHelp'
import type { ModelAnswerHelp } from './aiClient'

const HELP: ModelAnswerHelp = {
    schemaVersion: 'model-answer-v1',
    modelAnswer: "Yes, I'll have the chicken, please.",
    modelAnswerPersian: 'بله، مرغ می‌خورم لطفاً.',
    hint: 'How do you politely say yes and name the dish?',
    hintPersian: 'چطور مؤدبانه بله بگویی و نام غذا را بگویی؟',
    opening: "Yes, I'll have",
    openingPersian: 'بله، می‌خورم',
    vocabulary: [{ english: "I'll have…", persian: '…می‌خورم', why: 'The natural way to order.', whyPersian: 'روش طبیعی سفارش دادن.' }],
    patterns: [{ pattern: "I'll have + noun, please.", persian: 'اسم + می‌خورم، لطفاً.', example: "I'll have the salad, please.", examplePersian: 'سالاد می‌خورم لطفاً.' }],
    grammarNote: `"'ll" is short for "will".`,
    grammarNotePersian: '«\'ll» شکل کوتاه «will» است.',
}

const SETTINGS = { provider: 'ollama' as const, model: '', allowFallback: false, explanationLanguage: 'bilingual' as const, selfReportedLevel: 'A2' }
const TASK = { promptEnglish: 'The waiter asks: Are you ready to order?', promptPersian: 'گارسون می‌پرسد: آماده سفارش هستید؟' }

describe('assistance classification (which kind of help an answer had)', () => {
    it('"I don\'t know" and "show an example" reveal the model answer', () => {
        expect(assistanceFor('dont-know')).toBe('model')
        expect(assistanceFor('example')).toBe('model')
    })

    it('a hint is the lighter kind — it must stay distinguishable from the full answer', () => {
        expect(assistanceFor('hint')).toBe('hint')
        expect(assistanceFor('hint')).not.toBe(assistanceFor('dont-know'))
    })
})

describe('help request', () => {
    it('carries the task, level and optional conversation context to the gateway', () => {
        const payload = buildHelpRequest(
            { ...TASK, targetExpressions: ["I'll have"] },
            SETTINGS,
            { kind: 'scenario', turns: [{ role: 'partner', text: 'Are you ready to order?' }] },
        )

        expect(payload.task.promptEnglish).toBe(TASK.promptEnglish)
        expect(payload.task.targetExpressions).toEqual(["I'll have"])
        expect(payload.learner.selfReportedLevel).toBe('A2')
        expect(payload.context?.kind).toBe('scenario')
    })

    it('omits empty optional fields rather than sending blanks', () => {
        const payload = buildHelpRequest(TASK, SETTINGS)

        expect(payload.task).not.toHaveProperty('targetExpressions')
        expect(payload.task).not.toHaveProperty('situation')
        expect(payload.context).toBeNull()
    })
})

describe('what each control reveals', () => {
    it('"I don\'t know" and "show an example" show the complete model answer', () => {
        expect(helpView('dont-know', HELP).showModel).toBe(true)
        expect(helpView('example', HELP).showModel).toBe(true)
    })

    it('"give me a hint" never reveals the complete answer', () => {
        const view = helpView('hint', HELP)

        expect(view.showModel).toBe(false)
        expect(view.hint).toBe(HELP.hint)
        expect(view.opening).toBe(HELP.opening)
        /* The full answer is not part of a hint-tier view. */
        expect(JSON.stringify(view)).not.toContain(HELP.modelAnswer)
    })
})

describe('guarded response handling (never throws, never fabricates)', () => {
    const ok: HelpRequester = async () => ({ help: HELP, meta: { provider: 'cloud', model: 'gemini-tutor', fallbackUsed: false } })

    it('returns the validated help', async () => {
        const result = await requestHelp(ok, buildHelpRequest(TASK, SETTINGS))

        expect(result.source).toBe('help')
        expect(result.source === 'help' && result.help.modelAnswer).toBe(HELP.modelAnswer)
    })

    it('a response without a Persian meaning is refused — help is never shown half-fabricated', async () => {
        const result = await requestHelp(async () => ({ help: { ...HELP, modelAnswerPersian: '' }, meta: {} }), buildHelpRequest(TASK, SETTINGS))

        expect(result.source).toBe('unavailable')
    })

    it('a network / provider failure becomes a message, not an exception', async () => {
        const result = await requestHelp(async () => { throw new Error('gateway down') }, buildHelpRequest(TASK, SETTINGS))

        expect(result.source).toBe('unavailable')
        expect(result.source === 'unavailable' && result.message).toBeTruthy()
    })

    it('a malformed payload is rejected', () => {
        expect(isModelAnswerHelp(null)).toBe(false)
        expect(isModelAnswerHelp({ ...HELP, schemaVersion: 'other-v9' })).toBe(false)
        expect(isModelAnswerHelp({ ...HELP, patterns: 'nope' })).toBe(false)
        expect(isModelAnswerHelp(HELP)).toBe(true)
    })
})
