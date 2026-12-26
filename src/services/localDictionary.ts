import { lemmaCandidates } from './vocabularyResolver'

/**
 * Offline English->Persian dictionary (~36k headwords and phrases), built from
 * the "english-persian-dictionary" npm package by `scripts/build-persian-dictionary.mjs`
 * — see docs/PERSIAN_DICTIONARY_ATTRIBUTION.md for source, license and version.
 *
 * This is the primary lookup for ordinary vocabulary: it never calls the AI
 * gateway, never hits the network after the one-time fetch below, and a miss
 * here is a real "not in the installed corpus", not a fabricated guess.
 */

interface DictionaryFile {
    entries: Record<string, string[]>
}

let dictionaryPromise: Promise<Map<string, string[]>> | null = null
let overridesPromise: Promise<Map<string, string[]>> | null = null

function fetchDictionaryFile(url: string): Promise<Map<string, string[]>> {
    return fetch(url)
        .then(response => (response.ok ? response.json() : null))
        .then((file: DictionaryFile | null) => new Map(Object.entries(file?.entries ?? {})))
        .catch(() => new Map<string, string[]>())
}

function loadDictionary(): Promise<Map<string, string[]>> {
    dictionaryPromise ??= fetchDictionaryFile('/data/dictionary/en-fa.json')
    return dictionaryPromise
}

/**
 * Reviewed, app-specific translations for words the licensed dataset above genuinely lacks
 * (mostly modern/technical vocabulary and base forms) — see `scripts/vocabulary-coverage-report.mjs`,
 * which is what identified the gaps this file closes. Hand-authored for this app, not a licensed
 * dataset; same trust tier as the main dictionary, just tracked separately for the coverage audit.
 */
function loadOverrides(): Promise<Map<string, string[]>> {
    overridesPromise ??= fetchDictionaryFile('/data/dictionary/app-overrides.json')
    return overridesPromise
}

/** Preloads both dictionaries before they're needed, so the first lookup doesn't pay the fetch cost. */
export function warmLocalDictionary(): void {
    void loadDictionary()
    void loadOverrides()
}

/** Clears the in-memory dictionary caches. Exposed for tests that need each case to hit a fresh fetch mock. */
export function clearLocalDictionaryCache(): void {
    dictionaryPromise = null
    overridesPromise = null
}

function findIn(dictionary: Map<string, string[]>, surface: string): string[] | null {
    const exact = surface.normalize('NFC').trim().toLowerCase()
    const direct = dictionary.get(exact)
    if (direct) return direct

    for (const candidate of lemmaCandidates(surface)) {
        const meanings = dictionary.get(candidate)
        if (meanings) return meanings
    }

    return null
}

/**
 * Looks up a word or short phrase. Tries the exact (normalized) text first —
 * so phrases and idioms match — then lemma/inflection candidates for a single word,
 * then the same against the reviewed app-specific overrides.
 * Returns the Persian senses in the dataset's own order, or null when genuinely absent.
 */
export async function lookupLocalDictionary(surface: string): Promise<string[] | null> {
    const found = findIn(await loadDictionary(), surface)
    if (found) return found

    return findIn(await loadOverrides(), surface)
}
