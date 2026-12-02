import type { LabLesson, LabManifest, LabModuleManifest } from '../types/engineeringLab'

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
