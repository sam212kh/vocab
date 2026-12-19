import type {
    ReadingManifest,
    ReadingPassage,
    ReadingPassageManifest,
} from '../types/reading'

/** In-memory, per-session cache — same fix as vocabulary.ts's loadManifest/loadLesson: static content, so re-fetching on every view mount is pure waste. */
let manifestPromise: Promise<ReadingManifest> | null = null
const passageCache = new Map<string, Promise<ReadingPassage>>()

export function clearReadingContentCache(): void {
    manifestPromise = null
    passageCache.clear()
}

async function fetchReadingManifest(): Promise<ReadingManifest> {
    const response = await fetch('/data/reading/manifest.json')

    if (!response.ok) {
        throw new Error(`Could not load reading manifest (${response.status})`)
    }

    const manifest = (await response.json()) as ReadingManifest

    if (!manifest || !Array.isArray(manifest.passages)) {
        throw new Error('Invalid reading manifest format')
    }

    return manifest
}

export function loadReadingManifest(): Promise<ReadingManifest> {
    if (!manifestPromise) {
        manifestPromise = fetchReadingManifest().catch(error => {
            manifestPromise = null
            throw error
        })
    }

    return manifestPromise
}

async function fetchReadingPassage(
    passage: ReadingPassageManifest,
    file: string
): Promise<ReadingPassage> {
    const response = await fetch(`/data/reading/${file}`)

    if (!response.ok) {
        throw new Error(`Failed to load reading passage ${passage.id} (${response.status})`)
    }

    const raw = (await response.json()) as ReadingPassage

    if (!raw || typeof raw !== 'object' || !Array.isArray(raw.paragraphs)) {
        throw new Error(`Invalid reading passage format: ${passage.id}`)
    }

    return {
        id: raw.id ?? passage.id,
        title: raw.title ?? passage.title,
        paragraphs: raw.paragraphs,
        vocabulary: Array.isArray(raw.vocabulary) ? raw.vocabulary : [],
        exercises: Array.isArray(raw.exercises) ? raw.exercises : [],
        learningObjectives: raw.learningObjectives,
    }
}

export function loadReadingPassage(
    passage: ReadingPassageManifest
): Promise<ReadingPassage> {
    const file = passage.file.replace(/^\.\//, '').replace(/^\//, '')

    const cached = passageCache.get(file)
    if (cached) return cached

    const pending = fetchReadingPassage(passage, file).catch(error => {
        passageCache.delete(file)
        throw error
    })

    passageCache.set(file, pending)
    return pending
}
