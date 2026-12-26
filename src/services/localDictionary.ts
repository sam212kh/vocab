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

function loadDictionary(): Promise<Map<string, string[]>> {
    dictionaryPromise ??= fetch('/data/dictionary/en-fa.json')
        .then(response => (response.ok ? response.json() : null))
        .then((file: DictionaryFile | null) => new Map(Object.entries(file?.entries ?? {})))
        .catch(() => new Map<string, string[]>())

    return dictionaryPromise
}

/** Preloads the dictionary before it's needed, so the first lookup doesn't pay the fetch cost. */
export function warmLocalDictionary(): void {
    void loadDictionary()
}

/** Clears the in-memory dictionary cache. Exposed for tests that need each case to hit a fresh fetch mock. */
export function clearLocalDictionaryCache(): void {
    dictionaryPromise = null
}

/**
 * Looks up a word or short phrase. Tries the exact (normalized) text first —
 * so phrases and idioms match — then lemma/inflection candidates for a single word.
 * Returns the Persian senses in the dataset's own order, or null when genuinely absent.
 */
export async function lookupLocalDictionary(surface: string): Promise<string[] | null> {
    const dictionary = await loadDictionary()

    const exact = surface.normalize('NFC').trim().toLowerCase()
    const direct = dictionary.get(exact)
    if (direct) return direct

    for (const candidate of lemmaCandidates(surface)) {
        const meanings = dictionary.get(candidate)
        if (meanings) return meanings
    }

    return null
}
