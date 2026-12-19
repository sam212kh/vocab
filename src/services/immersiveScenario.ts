import type { ImmersiveManifest, ImmersiveScenario } from '../types/immersive'

/** In-memory, per-session cache — same fix as vocabulary.ts's loadManifest/loadLesson: static content, so re-fetching on every view mount is pure waste. */
let manifestPromise: Promise<ImmersiveManifest['scenarios']> | null = null
const scenarioCache = new Map<string, Promise<ImmersiveScenario>>()

export function clearImmersiveContentCache(): void {
    manifestPromise = null
    scenarioCache.clear()
}

async function fetchImmersiveManifest() {
    const response = await fetch('/data/immersive/manifest.json')
    if (!response.ok) throw new Error(`Could not load immersive scenarios (${response.status})`)

    const manifest = (await response.json()) as ImmersiveManifest
    if (!manifest || !Array.isArray(manifest.scenarios)) throw new Error('Invalid immersive scenario manifest')
    return manifest.scenarios
}

export function loadImmersiveManifest(): Promise<ImmersiveManifest['scenarios']> {
    if (!manifestPromise) {
        manifestPromise = fetchImmersiveManifest().catch(error => {
            manifestPromise = null
            throw error
        })
    }

    return manifestPromise
}

async function fetchImmersiveScenario(id: string): Promise<ImmersiveScenario> {
    const response = await fetch(`/data/immersive/${encodeURIComponent(id)}.json`)
    if (!response.ok) throw new Error(`Could not load immersive scenario (${response.status})`)

    const scenario = (await response.json()) as ImmersiveScenario
    if (!scenario || !scenario.id || !Array.isArray(scenario.stages) || !scenario.aiRole) {
        throw new Error(`Invalid immersive scenario: ${id}`)
    }
    return scenario
}

export function loadImmersiveScenario(id: string): Promise<ImmersiveScenario> {
    const cached = scenarioCache.get(id)
    if (cached) return cached

    const pending = fetchImmersiveScenario(id).catch(error => {
        scenarioCache.delete(id)
        throw error
    })

    scenarioCache.set(id, pending)
    return pending
}

export function nextDifficulty(current: number, independentSuccesses: number, recentFailures: number): number {
    if (recentFailures >= 2) return Math.max(1, current - 1)
    if (independentSuccesses >= 3) return Math.min(5, current + 1)
    return current
}

export function scenarioComplete(learnerTurns: number, stageCount: number): boolean {
    return learnerTurns >= Math.max(3, stageCount)
}
