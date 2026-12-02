import { ref } from 'vue'
import { defineStore } from 'pinia'

import { createVersionedRepository } from '../persistence/versionedStorage'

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
}

export const LAB_STORAGE_KEY = 'english-upgrade-engineering-lab'
export const LAB_STORAGE_VERSION = 1
const MAX_DRAFTS = 40
const MAX_DRAFT_LENGTH = 4000

export function migrateLabState(raw: unknown): LabState {
    const empty: LabState = { modules: {}, last: null, drafts: {} }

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

    return { modules, last, drafts }
}

const repository = createVersionedRepository<LabState>({
    key: LAB_STORAGE_KEY,
    version: LAB_STORAGE_VERSION,
    defaultValue: () => ({ modules: {}, last: null, drafts: {} }),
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

    function clear() {
        state.value = { modules: {}, last: null, drafts: {} }
        save()
    }

    return { state, visit, completeStep, stepsDone, draftFor, setDraft, clear }
})
