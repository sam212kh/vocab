import { ref } from 'vue'
import { defineStore } from 'pinia'

import { createVersionedRepository } from '../persistence/versionedStorage'

import type { LabDailyState, LabScenarioState, LabTurn } from '../types/engineeringLab'
import type { PromptAttemptState } from '../types/promptWorkshop'
import type { ModelAnswerHelp } from '../services/aiClient'

/**
 * Navigation/resume state ONLY. What the learner knows lives in the evidence ledger;
 * nothing here is a proficiency claim. Completed steps mean "attempted", not "mastered".
 */

export type LabStep = 'teach' | 'check' | 'listen' | 'produce'

export const LAB_STEPS: LabStep[] = ['teach', 'check', 'listen', 'produce']

export interface LabModuleState {
    /** Steps the learner went through. */
    done: LabStep[]
    updatedAt: number
}

export interface LabState {
    modules: Record<string, LabModuleState>
    last: { moduleId: string; step: LabStep } | null
    /** Unsent production drafts, keyed `moduleId/taskId`, so a failed evaluation never loses text. */
    drafts: Record<string, string>
    /** Scenario transcripts, so a simulation can be left and resumed. Capped — localStorage is small. */
    scenarios: Record<string, LabScenarioState>
    /** Prompt Workshop attempts. `submissions` is what unlocks the reference prompt, so it is persisted. */
    prompts: Record<string, PromptAttemptState>
    /** Daily challenge: which item today's is, what has been served, and the streak. */
    daily: LabDailyState | null
}

export const LAB_STORAGE_KEY = 'english-upgrade-engineering-lab'
export const LAB_STORAGE_VERSION = 1
const MAX_DRAFTS = 40
const MAX_DRAFT_LENGTH = 4000
const MAX_SCENARIOS = 12
const MAX_TURNS = 60
const MAX_TURN_LENGTH = 4000
const MAX_PROMPT_ATTEMPTS = 12
const MAX_SUBMISSIONS = 8
const MAX_PROMPT_LENGTH = 8000
const MAX_SEEN = 120

function sanitizeTurn(raw: unknown): LabTurn | null {
    if (!raw || typeof raw !== 'object') return null

    const value = raw as Partial<LabTurn>

    if ((value.role !== 'ai' && value.role !== 'learner') || typeof value.text !== 'string' || !value.text) return null
    if (typeof value.stepId !== 'string' || typeof value.at !== 'number') return null

    return {
        role: value.role,
        text: value.text.slice(0, MAX_TURN_LENGTH),
        stepId: value.stepId,
        at: value.at,
        ...(value.inputMethod === 'voice' || value.inputMethod === 'text' ? { inputMethod: value.inputMethod } : {}),
        ...(typeof value.voiceConfidence === 'number' ? { voiceConfidence: value.voiceConfidence } : {}),
        /* Unknown assistance defaults to assisted: never grant independence by omission. */
        ...(value.assisted === true ? { assisted: true } : {}),
    }
}

/** Only the field the UI actually reads is required; everything else defaults away rather than discarding a persisted answer over one missing cosmetic field. */
function sanitizeModelAnswer(raw: unknown): ModelAnswerHelp | null {
    if (!raw || typeof raw !== 'object') return null

    const value = raw as Partial<ModelAnswerHelp>
    const str = (v: unknown) => (typeof v === 'string' ? v : '')

    if (!value.modelAnswer) return null

    return {
        schemaVersion: 'model-answer-v1',
        modelAnswer: value.modelAnswer,
        modelAnswerPersian: str(value.modelAnswerPersian),
        hint: str(value.hint),
        hintPersian: str(value.hintPersian),
        opening: str(value.opening),
        openingPersian: str(value.openingPersian),
        vocabulary: Array.isArray(value.vocabulary) ? value.vocabulary : [],
        patterns: Array.isArray(value.patterns) ? value.patterns : [],
        grammarNote: str(value.grammarNote),
        grammarNotePersian: str(value.grammarNotePersian),
    }
}

function sanitizeStepModelAnswers(raw: unknown): Record<string, ModelAnswerHelp> | undefined {
    if (!raw || typeof raw !== 'object') return undefined

    const out: Record<string, ModelAnswerHelp> = {}

    for (const [stepId, value] of Object.entries(raw as Record<string, unknown>)) {
        const sanitized = sanitizeModelAnswer(value)
        if (sanitized) out[stepId] = sanitized
    }

    return Object.keys(out).length ? out : undefined
}

function sanitizeScenario(raw: unknown): LabScenarioState | null {
    if (!raw || typeof raw !== 'object') return null

    const value = raw as Partial<LabScenarioState>

    if (typeof value.scenarioId !== 'string' || !value.scenarioId) return null

    const strings = (list: unknown) => (Array.isArray(list) ? list.filter((item): item is string => typeof item === 'string') : [])
    const stepModelAnswers = sanitizeStepModelAnswers(value.stepModelAnswers)

    return {
        scenarioId: value.scenarioId,
        stepIndex: typeof value.stepIndex === 'number' && value.stepIndex >= 0 ? Math.floor(value.stepIndex) : 0,
        turns: (Array.isArray(value.turns) ? value.turns : []).map(sanitizeTurn).filter((turn): turn is LabTurn => turn !== null).slice(-MAX_TURNS),
        status: value.status === 'completed' ? 'completed' : 'active',
        startedAt: typeof value.startedAt === 'number' ? value.startedAt : 0,
        incompleteSteps: strings(value.incompleteSteps),
        hintedSteps: strings(value.hintedSteps),
        /* Absent in state saved before guided help existed: no step had the full model shown. */
        modelAnsweredSteps: strings(value.modelAnsweredSteps),
        metSteps: strings(value.metSteps),
        ...(stepModelAnswers ? { stepModelAnswers } : {}),
    }
}

/**
 * A corrupt or hand-edited attempt must not silently unlock the reference prompt, so a
 * submission list that cannot be read is treated as "no submissions yet" — the learner
 * writes first. `revealedAt` survives: once seen, it stays seen.
 */
function sanitizePromptAttempt(raw: unknown): PromptAttemptState | null {
    if (!raw || typeof raw !== 'object') return null

    const value = raw as Partial<PromptAttemptState>

    if (typeof value.challengeId !== 'string' || !value.challengeId) return null

    const submissions = (Array.isArray(value.submissions) ? value.submissions : [])
        .filter((item): item is { text: string; at: number } =>
            !!item && typeof item === 'object' && typeof item.text === 'string' && !!item.text.trim() && typeof item.at === 'number')
        .slice(-MAX_SUBMISSIONS)
        .map(item => ({ text: item.text.slice(0, MAX_PROMPT_LENGTH), at: item.at }))

    return {
        challengeId: value.challengeId,
        draft: typeof value.draft === 'string' ? value.draft.slice(0, MAX_PROMPT_LENGTH) : '',
        submissions,
        revealedAt: typeof value.revealedAt === 'number' ? value.revealedAt : null,
    }
}

/**
 * A corrupt daily state must not hand out a fake streak. Anything unreadable resets the
 * counters rather than guessing: an invented streak is worse than a lost one.
 */
function sanitizeDaily(raw: unknown): LabDailyState | null {
    if (!raw || typeof raw !== 'object') return null

    const value = raw as Partial<LabDailyState>
    const day = (key: unknown) => (typeof key === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(key) ? key : null)

    const lastCompletedDay = day(value.lastCompletedDay)
    const streak = typeof value.streak === 'number' && Number.isFinite(value.streak) && value.streak > 0 ? Math.floor(value.streak) : 0

    return {
        day: day(value.day) ?? '',
        itemId: typeof value.itemId === 'string' ? value.itemId : '',
        completedDay: day(value.completedDay),
        seen: (Array.isArray(value.seen) ? value.seen : []).filter((id): id is string => typeof id === 'string' && !!id).slice(-MAX_SEEN),
        /* A streak with no last-completed day cannot be true, so it is dropped. */
        streak: lastCompletedDay ? streak : 0,
        lastCompletedDay,
    }
}

export function migrateLabState(raw: unknown): LabState {
    const empty: LabState = { modules: {}, last: null, drafts: {}, scenarios: {}, prompts: {}, daily: null }

    if (!raw || typeof raw !== 'object') return empty

    const value = raw as Partial<LabState>
    const modules: LabState['modules'] = {}

    for (const [id, state] of Object.entries(value.modules ?? {})) {
        if (!state || typeof state !== 'object') continue

        const done = Array.isArray(state.done) ? state.done.filter((step): step is LabStep => LAB_STEPS.includes(step as LabStep)) : []

        modules[id] = { done: [...new Set(done)], updatedAt: typeof state.updatedAt === 'number' ? state.updatedAt : 0 }
    }

    const last = value.last && typeof value.last.moduleId === 'string' && LAB_STEPS.includes(value.last.step) ? { moduleId: value.last.moduleId, step: value.last.step } : null

    const drafts: Record<string, string> = {}

    for (const [key, text] of Object.entries(value.drafts ?? {})) if (typeof text === 'string' && text) drafts[key] = text.slice(0, MAX_DRAFT_LENGTH)

    const scenarios: Record<string, LabScenarioState> = {}

    for (const [id, state] of Object.entries(value.scenarios ?? {})) {
        const sanitized = sanitizeScenario(state)

        if (sanitized) scenarios[id] = sanitized
    }

    const prompts: Record<string, PromptAttemptState> = {}

    for (const [id, attempt] of Object.entries(value.prompts ?? {})) {
        const sanitized = sanitizePromptAttempt(attempt)

        if (sanitized) prompts[id] = sanitized
    }

    return { modules, last, drafts, scenarios, prompts, daily: sanitizeDaily(value.daily) }
}

const repository = createVersionedRepository<LabState>({
    key: LAB_STORAGE_KEY,
    version: LAB_STORAGE_VERSION,
    defaultValue: () => ({ modules: {}, last: null, drafts: {}, scenarios: {}, prompts: {}, daily: null }),
    migrate: migrateLabState,
})

export const useEngineeringLabStore = defineStore('engineeringLab', () => {
    const state = ref<LabState>(repository.load().value)

    function save() {
        repository.save(state.value)
    }

    function visit(moduleId: string, step: LabStep) {
        state.value.last = { moduleId, step }
        save()
    }

    function completeStep(moduleId: string, step: LabStep) {
        const module = state.value.modules[moduleId] ?? { done: [], updatedAt: 0 }

        if (!module.done.includes(step)) module.done.push(step)

        module.updatedAt = Date.now()
        state.value.modules[moduleId] = module
        save()
    }

    function stepsDone(moduleId: string): LabStep[] {
        return state.value.modules[moduleId]?.done ?? []
    }

    function draftFor(moduleId: string, taskId: string): string {
        return state.value.drafts[`${moduleId}/${taskId}`] ?? ''
    }

    function setDraft(moduleId: string, taskId: string, text: string) {
        const key = `${moduleId}/${taskId}`

        if (text.trim()) state.value.drafts[key] = text.slice(0, MAX_DRAFT_LENGTH)
        else delete state.value.drafts[key]

        const keys = Object.keys(state.value.drafts)

        for (const old of keys.slice(0, Math.max(0, keys.length - MAX_DRAFTS))) delete state.value.drafts[old]

        save()
    }

    function scenarioState(scenarioId: string): LabScenarioState | null {
        return state.value.scenarios[scenarioId] ?? null
    }

    function saveScenario(next: LabScenarioState) {
        /* Keep the transcript bounded: old turns are dropped, never the progress itself. */
        state.value.scenarios[next.scenarioId] = { ...next, turns: next.turns.slice(-MAX_TURNS) }

        const ids = Object.keys(state.value.scenarios)

        for (const old of ids.slice(0, Math.max(0, ids.length - MAX_SCENARIOS))) delete state.value.scenarios[old]

        save()
    }

    function resetScenario(scenarioId: string) {
        delete state.value.scenarios[scenarioId]
        save()
    }

    function promptAttempt(challengeId: string): PromptAttemptState | null {
        return state.value.prompts[challengeId] ?? null
    }

    function savePromptAttempt(next: PromptAttemptState) {
        state.value.prompts[next.challengeId] = {
            ...next,
            draft: next.draft.slice(0, MAX_PROMPT_LENGTH),
            submissions: next.submissions.slice(-MAX_SUBMISSIONS),
        }

        const ids = Object.keys(state.value.prompts)

        for (const old of ids.slice(0, Math.max(0, ids.length - MAX_PROMPT_ATTEMPTS))) delete state.value.prompts[old]

        save()
    }

    function dailyState(): LabDailyState | null {
        return state.value.daily
    }

    function saveDaily(next: LabDailyState) {
        state.value.daily = { ...next, seen: next.seen.slice(-MAX_SEEN) }
        save()
    }

    function clear() {
        state.value = { modules: {}, last: null, drafts: {}, scenarios: {}, prompts: {}, daily: null }
        save()
    }

    return { state, visit, completeStep, stepsDone, draftFor, setDraft, scenarioState, saveScenario, resetScenario, promptAttempt, savePromptAttempt, dailyState, saveDaily, clear }
})
