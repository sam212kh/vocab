import type { SpeakingManifest } from '../types/speaking'

/** In-memory, per-session cache — same fix as vocabulary.ts's loadManifest: static content, so every view mount re-fetching it over the network is pure waste. */
let manifestPromise: Promise<SpeakingManifest> | null = null

export function clearSpeakingContentCache(): void {
    manifestPromise = null
}

async function fetchSpeakingManifest(): Promise<SpeakingManifest> {
    const response = await fetch('/data/speaking/manifest.json')

    if (!response.ok) {
        throw new Error(`Could not load speaking topics (${response.status})`)
    }

    const manifest = (await response.json()) as SpeakingManifest

    if (!manifest || !Array.isArray(manifest.topics)) {
        throw new Error('Invalid speaking manifest format')
    }

    return manifest
}

export function loadSpeakingManifest(): Promise<SpeakingManifest> {
    if (!manifestPromise) {
        manifestPromise = fetchSpeakingManifest().catch(error => {
            manifestPromise = null
            throw error
        })
    }

    return manifestPromise
}
