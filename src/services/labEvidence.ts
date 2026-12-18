import { conceptKey, lexKey, objectiveKey } from './evidenceBridge'

import { NO_ANSWER } from '../types/evidence'
import type { RecordPerformanceInput } from '../stores/performance'
import type { EvidenceAssistance, EvidenceInput } from '../types/evidence'
import type { LabAnswerOutcome } from '../types/engineeringLab'

/**
 * Maps one evaluated Lab answer onto ledger inputs. PURE, same honesty contract as
 * careerEvidence / conversationEvidence:
 *
 * - Technical correctness (`concept:`), language quality (`lex:`) and communication
 *   (`objective:`) are SEPARATE items. One never derives from another.
 * - `cannot-judge` writes NO concept evidence (no verdict = no fact).
 * - Guided production (a frame / hint / shown model) is `independent:false`: recorded,
 *   never counted toward a stage.
 * - A self-check checklist is `verified:false`: recorded, never counted.
 * - Speaking evidence only when the answer was spoken.
 * - Finishing a lesson writes exposure (`view`) only — see `exposureInputs`.
 */

export interface LabAnswerEvidenceInput {
    /** Lesson/module id for objective keys, e.g. `communication/standup`. */
    moduleKey: string
    objectiveId?: string
    /** Distinct context: lesson task id, scenario id or daily-challenge id. Distinct contexts matter for stages. */
    ctx: string
    /** `application` = unscripted use inside a scenario/challenge step; otherwise a production task. */
    level: 'production' | 'application'
    inputMethod: 'text' | 'voice'
    voiceConfidence?: number | null
    /** false when a frame, hint, shown answer or AI-written text was used. */
    independent: boolean
    /** true only when judged by the AI gateway; false for a self-check checklist. */
    verified: boolean
    outcome: LabAnswerOutcome
    /** Target expressions the learner was asked to use, with whether each was used correctly. */
    expressions?: { text: string; ok: boolean }[]
    /** WHICH kind of help was used before the answer. Kept so hint- and model-assisted stay distinguishable. */
    assistance?: EvidenceAssistance
    at?: number
}

export interface LabAnswerEvidence {
    evidence: EvidenceInput[]
    performance: RecordPerformanceInput[]
}

export function evidenceForLabAnswer(input: LabAnswerEvidenceInput): LabAnswerEvidence {
    const evidence: EvidenceInput[] = []
    const performance: RecordPerformanceInput[] = []

    const skill = input.inputMethod === 'voice' ? 'speaking' : 'writing'
    const mode = input.level
    const { outcome } = input

    const base = { mode, independent: input.independent, verified: input.verified, ctx: input.ctx, skill, at: input.at, ...(input.assistance ? { assistance: input.assistance } : {}) } as const

    if (outcome.conceptId && outcome.technical !== 'cannot-judge') {
        evidence.push({ ...base, key: conceptKey(outcome.conceptId), kind: 'concept', ok: outcome.technical === 'correct', q: outcome.technical })
    }

    for (const expression of input.expressions ?? []) {
        evidence.push({ ...base, key: lexKey(expression.text), kind: 'expression', ok: expression.ok })
    }

    if (input.objectiveId && outcome.communicationMet !== null) {
        evidence.push({ ...base, key: objectiveKey(input.moduleKey, input.objectiveId), kind: 'objective', ok: outcome.communicationMet })
    }

    /* Skill analytics: only AI-verified results; language judged from language issues alone. */
    if (input.verified) {
        const activityId = `lab-${input.ctx}`

        if (input.inputMethod === 'voice') {
            performance.push({ skill: 'speaking', activityId, lessonId: input.moduleKey, result: 'correct', confidence: input.voiceConfidence ?? null, context: 'professional' })
        }

        performance.push({
            skill: 'writing',
            activityId,
            lessonId: input.moduleKey,
            result: outcome.languageIssues === 0 ? 'correct' : 'incorrect',
            errorCategories: outcome.languageIssues === 0 ? [] : ['grammar'],
            context: 'professional',
        })
    }

    return { evidence, performance }
}

/** Opening or finishing a lesson is exposure, never knowledge. */
export function exposureInputs(expressionTexts: string[], ctx: string, at?: number): EvidenceInput[] {
    return expressionTexts.map(text => ({ key: lexKey(text), kind: 'expression' as const, mode: 'view' as const, ok: null, ctx, at }))
}

/**
 * What an "I don't know" on a Lab production task evidences. PURE.
 *
 * The learner produced nothing, so there is NO technical verdict and NO language judgement —
 * neither is invented. The objective and the target expressions are recorded as a NO-ANSWER
 * (`q: 'no-answer'`): a failed production, tallied apart from a wrong answer, so the item
 * joins the recovery queue and is re-taught rather than corrected.
 */
export function noAnswerEvidenceForLabTask(input: Omit<LabAnswerEvidenceInput, 'verified' | 'outcome' | 'expressions'> & { expressions?: string[] }): EvidenceInput[] {
    const skill = input.inputMethod === 'voice' ? 'speaking' : 'writing'
    const base = { mode: input.level, ok: false, independent: true, verified: true, q: NO_ANSWER, ctx: input.ctx, skill, at: input.at } as const

    const evidence: EvidenceInput[] = []

    if (input.objectiveId) evidence.push({ ...base, key: objectiveKey(input.moduleKey, input.objectiveId), kind: 'objective' })

    for (const text of input.expressions ?? []) evidence.push({ ...base, key: lexKey(text), kind: 'expression' })

    return evidence
}
