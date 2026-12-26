import { conceptKey, objectiveKey, exerciseKey } from './evidenceBridge'

import { NO_ANSWER } from '../types/evidence'

import type { RecordPerformanceInput } from '../stores/performance'
import type { EvidenceAssistance, EvidenceInput } from '../types/evidence'
import type { SkillName } from '../types/skillProfile'
import type {
    LabScenario,
    LabScenarioState,
    LabScenarioStep,
    LabStepStatus,
    LabTechnicalVerdict,
    LabTurn,
} from '../types/engineeringLab'
import type { ModelAnswerHelp } from './aiClient'

/**
 * The scenario state machine. PURE: no network, no storage, no Vue. The transport is
 * injected by the caller, so the whole progression is unit-testable without a gateway.
 *
 * A step ends when the AI judges its objective met, or when the step runs out of turns —
 * in which case it is recorded as INCOMPLETE and the scenario still moves on, rather than
 * trapping the learner in a loop or quietly pretending the objective was reached.
 */

export function startScenario(scenario: LabScenario, now = Date.now()): LabScenarioState {
    const first = scenario.steps[0]

    return {
        scenarioId: scenario.id,
        stepIndex: 0,
        turns: first ? [{ role: 'ai', text: first.aiOpening, stepId: first.id, at: now }] : [],
        status: first ? 'active' : 'completed',
        startedAt: now,
        incompleteSteps: [],
        hintedSteps: [],
        modelAnsweredSteps: [],
        metSteps: [],
    }
}

export function currentStep(scenario: LabScenario, state: LabScenarioState): LabScenarioStep | null {
    return scenario.steps[state.stepIndex] ?? null
}

/** Learner turns taken in the step the scenario is on. */
export function turnsInCurrentStep(scenario: LabScenario, state: LabScenarioState): number {
    const step = currentStep(scenario, state)

    if (!step) return 0

    return state.turns.filter(turn => turn.role === 'learner' && turn.stepId === step.id).length
}

export function turnsLeftInStep(scenario: LabScenario, state: LabScenarioState): number {
    const step = currentStep(scenario, state)

    return step ? Math.max(0, step.maxTurns - turnsInCurrentStep(scenario, state)) : 0
}

/**
 * Marks the step as helped. Recorded, because every later turn in this step is assisted.
 * `kind` says how much help: 'hint' is a nudge, 'model' means the full answer was shown.
 * The strongest help seen for a step is the one kept.
 */
export function revealHint(state: LabScenarioState, stepId: string, kind: EvidenceAssistance = 'hint'): LabScenarioState {
    const base = state.hintedSteps.includes(stepId) ? state : { ...state, hintedSteps: [...state.hintedSteps, stepId] }

    if (kind === 'model') return { ...base, modelAnsweredSteps: base.modelAnsweredSteps.includes(stepId) ? base.modelAnsweredSteps : [...base.modelAnsweredSteps, stepId] }

    return base
}

/**
 * Persists the full model answer for a step onto the state itself, so it survives a page
 * refresh or a later visit instead of living only in the component's transient guidance ref.
 * Shares revealHint's 'strongest help seen' bookkeeping, since showing the complete answer
 * always counts as the 'model' tier of assistance.
 */
export function recordModelAnswer(state: LabScenarioState, stepId: string, answer: ModelAnswerHelp): LabScenarioState {
    const base = revealHint(state, stepId, 'model')

    return { ...base, stepModelAnswers: { ...base.stepModelAnswers, [stepId]: answer } }
}

/** How much help the learner has had in a step: none, a hint, or the full model answer. */
export function stepAssistance(state: LabScenarioState, stepId: string): EvidenceAssistance | null {
    if (state.modelAnsweredSteps.includes(stepId)) return 'model'
    if (state.hintedSteps.includes(stepId)) return 'hint'

    return null
}

export interface LearnerTurnInput {
    text: string
    inputMethod: 'text' | 'voice'
    voiceConfidence?: number | null
    at?: number
}

export function appendLearnerTurn(scenario: LabScenario, state: LabScenarioState, input: LearnerTurnInput): LabScenarioState {
    const step = currentStep(scenario, state)

    if (!step || state.status !== 'active' || !input.text.trim()) return state

    const turn: LabTurn = {
        role: 'learner',
        text: input.text.trim(),
        stepId: step.id,
        at: input.at ?? Date.now(),
        inputMethod: input.inputMethod,
        voiceConfidence: input.voiceConfidence ?? null,
        assisted: state.hintedSteps.includes(step.id),
    }

    return { ...state, turns: [...state.turns, turn] }
}

export interface AiTurnInput {
    reply: string
    stepStatus: LabStepStatus
    at?: number
}

export interface AiTurnOutcome {
    state: LabScenarioState
    /** The step just ended (met or out of turns). */
    stepEnded: boolean
    /** It ended without the objective being met. */
    stepIncomplete: boolean
    finished: boolean
}

/**
 * Folds one AI reply into the state. The objective being met advances the scenario;
 * running out of turns also advances it, but marks the step incomplete.
 */
export function appendAiTurn(scenario: LabScenario, state: LabScenarioState, input: AiTurnInput): AiTurnOutcome {
    const step = currentStep(scenario, state)

    if (!step || state.status !== 'active') return { state, stepEnded: false, stepIncomplete: false, finished: state.status === 'completed' }

    const at = input.at ?? Date.now()
    const withReply: LabScenarioState = { ...state, turns: [...state.turns, { role: 'ai', text: input.reply, stepId: step.id, at }] }

    const met = input.stepStatus === 'objective-met'
    const outOfTurns = turnsInCurrentStep(scenario, withReply) >= step.maxTurns

    if (!met && !outOfTurns) return { state: withReply, stepEnded: false, stepIncomplete: false, finished: false }

    const advanced: LabScenarioState = {
        ...withReply,
        stepIndex: withReply.stepIndex + 1,
        /* Unaided only: a hinted step never counts as met. */
        metSteps: met && !withReply.hintedSteps.includes(step.id) ? [...withReply.metSteps, step.id] : withReply.metSteps,
        incompleteSteps: met ? withReply.incompleteSteps : [...withReply.incompleteSteps, step.id],
    }

    const next = scenario.steps[advanced.stepIndex]

    if (!next) return { state: { ...advanced, status: 'completed' }, stepEnded: true, stepIncomplete: !met, finished: true }

    return {
        state: { ...advanced, turns: [...advanced.turns, { role: 'ai', text: next.aiOpening, stepId: next.id, at }] },
        stepEnded: true,
        stepIncomplete: !met,
        finished: false,
    }
}

/** Transcript of the step the scenario is on, oldest first — what the gateway needs for context. */
export function stepTranscript(scenario: LabScenario, state: LabScenarioState): LabTurn[] {
    const step = currentStep(scenario, state)

    return step ? state.turns.filter(turn => turn.stepId === step.id) : []
}

export function scenarioProgress(scenario: LabScenario, state: LabScenarioState): { done: number; total: number; met: number } {
    return { done: Math.min(state.stepIndex, scenario.steps.length), total: scenario.steps.length, met: state.metSteps.length }
}

/* ---------------- evidence ---------------- */

export interface ScenarioStepEvidenceInput {
    scenario: LabScenario
    step: LabScenarioStep
    /** The objective was met (AI judged). */
    met: boolean
    /** The learner revealed the hint during this step. */
    assisted: boolean
    /** WHICH kind of help was used — so hint- and model-assisted turns stay distinguishable. */
    assistance?: EvidenceAssistance | null
    /** The learner's own turns in this step. */
    learnerTurns: LabTurn[]
    /** Technical verdict for the step's concept, when the step had author-verified facts. */
    technical?: LabTechnicalVerdict
    at?: number
}

/**
 * What one finished scenario step evidences. PURE.
 *
 * A scenario step is unscripted use, so it records at APPLICATION level — but only the
 * communication objective. Technical correctness is a separate item and is written only
 * when the step carried author-verified facts and the model actually reached a verdict.
 * Voice evidence requires a spoken turn; a hinted step is never independent.
 */
export function evidenceForScenarioStep(input: ScenarioStepEvidenceInput): { evidence: EvidenceInput[]; performance: RecordPerformanceInput[] } {
    const { scenario, step } = input

    if (!input.learnerTurns.length) return { evidence: [], performance: [] }

    const spoke = input.learnerTurns.some(turn => turn.inputMethod === 'voice')
    const skill: SkillName = spoke ? 'speaking' : 'writing'
    const ctx = `scenario:${scenario.id}/${step.id}`
    const base = { mode: 'application' as const, independent: !input.assisted, verified: true, ctx, skill, at: input.at, ...(input.assistance ? { assistance: input.assistance } : {}) }

    const evidence: EvidenceInput[] = [
        { ...base, key: objectiveKey(`engineering-lab/scenario/${scenario.id}`, step.id), kind: 'objective', ok: input.met },
    ]

    const conceptId = step.conceptIds?.[0]

    if (conceptId && input.technical && input.technical !== 'cannot-judge') {
        evidence.push({ ...base, key: conceptKey(conceptId), kind: 'concept', ok: input.technical === 'correct', q: input.technical })
    }

    const confidences = input.learnerTurns.map(turn => turn.voiceConfidence).filter((value): value is number => typeof value === 'number')

    const performance: RecordPerformanceInput[] = [{
        skill,
        activityId: `lab-${ctx}`,
        lessonId: `engineering-lab/scenario/${scenario.id}`,
        result: input.met ? 'correct' : 'incorrect',
        confidence: confidences.length ? confidences.reduce((sum, value) => sum + value, 0) / confidences.length : null,
        context: 'professional',
    }]

    return { evidence, performance }
}

/**
 * What an "I don't know" in a scenario step evidences. PURE.
 * The learner could not produce the turn, so the communication objective and the step's
 * target concept are recorded as a NO-ANSWER — a failed production, tallied apart from a
 * wrong answer — so the step is re-taught rather than marked wrong.
 */
export function noAnswerEvidenceForScenarioStep(input: { scenario: LabScenario; step: LabScenarioStep; at?: number }): EvidenceInput[] {
    const ctx = `scenario:${input.scenario.id}/${input.step.id}`
    const base = { mode: 'application' as const, ok: false, independent: true, verified: true, q: NO_ANSWER, ctx, skill: 'speaking' as const, at: input.at }

    return [
        { ...base, key: objectiveKey(`engineering-lab/scenario/${input.scenario.id}`, input.step.id), kind: 'objective' },
        { ...base, key: exerciseKey(`scenario-turn:${input.scenario.id}/${input.step.id}`), kind: 'exercise' },
    ]
}
