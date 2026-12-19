import type { WritingManifest } from '../types/writing'

/** In-memory, per-session cache — same fix as vocabulary.ts's loadManifest: this is static content, so every view mount re-fetching it over the network is pure waste. */
let manifestPromise: Promise<WritingManifest> | null = null

export function clearWritingContentCache(): void {
    manifestPromise = null
}

async function fetchWritingManifest(): Promise<WritingManifest> {
    const response = await fetch('/data/writing/manifest.json')

    if (!response.ok) {
        throw new Error(`Could not load writing prompts (${response.status})`)
    }

    const manifest = (await response.json()) as WritingManifest

    if (!manifest || !Array.isArray(manifest.prompts)) {
        throw new Error('Invalid writing manifest format')
    }

    return manifest
}

export function loadWritingManifest(): Promise<WritingManifest> {
    if (!manifestPromise) {
        manifestPromise = fetchWritingManifest().catch(error => {
            manifestPromise = null
            throw error
        })
    }

    return manifestPromise
}
