import type {
    LabDailyItem,
    LabDailyManifestEntry,
    LabLesson,
    LabManifest,
    LabModuleManifest,
    LabScenario,
    LabScenarioManifestEntry,
} from '../types/engineeringLab'
import type { PromptChallenge, PromptChallengeManifestEntry } from '../types/promptWorkshop'

/** Per-session cache, same pattern as careerContent.ts. */
let manifestPromise: Promise<LabModuleManifest[]> | null = null
const lessonCache = new Map<string, Promise<LabLesson>>()

const BASE = '/data/engineering-lab'

export function clearEngineeringLabCache(): void {
    manifestPromise = null
    lessonCache.clear()
}

async function fetchManifest(): Promise<LabModuleManifest[]> {
    const response = await fetch(`${BASE}/manifest.json`)

    if (!response.ok) throw new Error(`Could not load Engineering Lab content (${response.status})`)

    const manifest = (await response.json()) as LabManifest

    if (!manifest || !Array.isArray(manifest.modules)) throw new Error('Invalid Engineering Lab manifest format')

    return manifest.modules
}

export function loadLabManifest(): Promise<LabModuleManifest[]> {
    if (!manifestPromise) {
        manifestPromise = fetchManifest().catch(error => {
            manifestPromise = null
            throw error
        })
    }

    return manifestPromise
}

export function loadLabLesson(module: Pick<LabModuleManifest, 'id' | 'file'>): Promise<LabLesson> {
    if (!module.file) return Promise.reject(new Error(`Module ${module.id} has no content yet`))

    const file = module.file.replace(/^\.\//, '').replace(/^\//, '')
    const cached = lessonCache.get(file)

    if (cached) return cached

    const pending = (async () => {
        const response = await fetch(`${BASE}/${file}`)

        if (!response.ok) throw new Error(`Failed to load module ${module.id} (${response.status})`)

        const raw = (await response.json()) as LabLesson

        if (!raw || typeof raw !== 'object' || !Array.isArray(raw.teach)) throw new Error(`Invalid module format: ${module.id}`)

        return raw
    })().catch(error => {
        lessonCache.delete(file)
        throw error
    })

    lessonCache.set(file, pending)

    return pending
}

/* ---------------- scenarios ---------------- */

let scenarioManifestPromise: Promise<LabScenarioManifestEntry[]> | null = null
const scenarioCache = new Map<string, Promise<LabScenario>>()

export function clearLabScenarioCache(): void {
    scenarioManifestPromise = null
    scenarioCache.clear()
}

export function loadScenarioManifest(): Promise<LabScenarioManifestEntry[]> {
    if (!scenarioManifestPromise) {
        scenarioManifestPromise = (async () => {
            const response = await fetch(`${BASE}/scenarios/manifest.json`)

            if (!response.ok) throw new Error(`Could not load Engineering Lab scenarios (${response.status})`)

            const manifest = (await response.json()) as { version: number; scenarios: LabScenarioManifestEntry[] }

            if (!manifest || !Array.isArray(manifest.scenarios)) throw new Error('Invalid Engineering Lab scenario manifest format')

            return manifest.scenarios
        })().catch(error => {
            scenarioManifestPromise = null
            throw error
        })
    }

    return scenarioManifestPromise
}

export function loadScenario(entry: Pick<LabScenarioManifestEntry, 'id' | 'file'>): Promise<LabScenario> {
    if (!entry.file) return Promise.reject(new Error(`Scenario ${entry.id} has no content yet`))

    const file = entry.file.replace(/^\.\//, '').replace(/^\//, '')
    const cached = scenarioCache.get(file)

    if (cached) return cached

    const pending = (async () => {
        const response = await fetch(`${BASE}/scenarios/${file}`)

        if (!response.ok) throw new Error(`Failed to load scenario ${entry.id} (${response.status})`)

        const raw = (await response.json()) as LabScenario

        if (!raw || typeof raw !== 'object' || !Array.isArray(raw.steps) || !raw.steps.length) throw new Error(`Invalid scenario format: ${entry.id}`)

        return raw
    })().catch(error => {
        scenarioCache.delete(file)
        throw error
    })

    scenarioCache.set(file, pending)

    return pending
}

/* ---------------- prompt workshop challenges ---------------- */

let promptManifestPromise: Promise<PromptChallengeManifestEntry[]> | null = null
const challengeCache = new Map<string, Promise<PromptChallenge>>()

export function clearPromptChallengeCache(): void {
    promptManifestPromise = null
    challengeCache.clear()
}

export function loadPromptManifest(): Promise<PromptChallengeManifestEntry[]> {
    if (!promptManifestPromise) {
        promptManifestPromise = (async () => {
            const response = await fetch(`${BASE}/prompts/manifest.json`)

            if (!response.ok) throw new Error(`Could not load prompt challenges (${response.status})`)

            const manifest = (await response.json()) as { version: number; challenges: PromptChallengeManifestEntry[] }

            if (!manifest || !Array.isArray(manifest.challenges)) throw new Error('Invalid prompt challenge manifest format')

            return manifest.challenges
        })().catch(error => {
            promptManifestPromise = null
            throw error
        })
    }

    return promptManifestPromise
}

export function loadPromptChallenge(entry: Pick<PromptChallengeManifestEntry, 'id' | 'file'>): Promise<PromptChallenge> {
    if (!entry.file) return Promise.reject(new Error(`Challenge ${entry.id} has no content yet`))

    const file = entry.file.replace(/^\.\//, '').replace(/^\//, '')
    const cached = challengeCache.get(file)

    if (cached) return cached

    const pending = (async () => {
        const response = await fetch(`${BASE}/prompts/${file}`)

        if (!response.ok) throw new Error(`Failed to load challenge ${entry.id} (${response.status})`)

        const raw = (await response.json()) as PromptChallenge

        if (!raw || typeof raw !== 'object' || !Array.isArray(raw.dimensions) || !raw.dimensions.length) {
            throw new Error(`Invalid challenge format: ${entry.id}`)
        }

        return raw
    })().catch(error => {
        challengeCache.delete(file)
        throw error
    })

    challengeCache.set(file, pending)

    return pending
}

/* ---------------- daily engineering challenge ---------------- */

let dailyManifestPromise: Promise<LabDailyManifestEntry[]> | null = null
const dailyCache = new Map<string, Promise<LabDailyItem>>()

export function clearLabDailyCache(): void {
    dailyManifestPromise = null
    dailyCache.clear()
}

export function loadDailyManifest(): Promise<LabDailyManifestEntry[]> {
    if (!dailyManifestPromise) {
        dailyManifestPromise = (async () => {
            const response = await fetch(`${BASE}/daily/manifest.json`)

            if (!response.ok) throw new Error(`Could not load the daily challenge (${response.status})`)

            const manifest = (await response.json()) as { version: number; items: LabDailyManifestEntry[] }

            if (!manifest || !Array.isArray(manifest.items)) throw new Error('Invalid daily challenge manifest format')

            return manifest.items
        })().catch(error => {
            dailyManifestPromise = null
            throw error
        })
    }

    return dailyManifestPromise
}

export function loadDailyItem(entry: Pick<LabDailyManifestEntry, 'id' | 'file'>): Promise<LabDailyItem> {
    if (!entry.file) return Promise.reject(new Error(`Daily item ${entry.id} has no content yet`))

    const file = entry.file.replace(/^\.\//, '').replace(/^\//, '')
    const cached = dailyCache.get(file)

    if (cached) return cached

    const pending = (async () => {
        const response = await fetch(`${BASE}/daily/${file}`)

        if (!response.ok) throw new Error(`Failed to load daily item ${entry.id} (${response.status})`)

        const raw = (await response.json()) as LabDailyItem

        if (!raw || typeof raw !== 'object' || !raw.prompt) throw new Error(`Invalid daily item format: ${entry.id}`)

        return raw
    })().catch(error => {
        dailyCache.delete(file)
        throw error
    })

    dailyCache.set(file, pending)

    return pending
}
