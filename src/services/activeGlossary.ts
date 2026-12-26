import { ref } from 'vue'

/**
 * Per-item authored vocabulary (a reading passage's `vocabulary`, a Lab lesson's
 * `teach` expressions, a Lab scenario's `concepts`) is not part of the main
 * oxford/hard corpus `GlobalVocabularyLookup.vue` resolves against, so without
 * this it falls straight to the AI "explain" fallback for every such word —
 * useless whenever the AI gateway is unreachable. Views that render authored
 * content register its words here; the lookup checks this before AI, never
 * before the real corpus (the corpus is the richer, reviewed source).
 */
const entries = ref(new Map<string, string>())

function normalizeKey(word: string): string {
    return word.trim().toLowerCase()
}

export function setActiveGlossary(items: { word: string; meaning: string }[]): void {
    const next = new Map<string, string>()
    for (const item of items) {
        const key = normalizeKey(item.word)
        if (key && item.meaning.trim()) next.set(key, item.meaning.trim())
    }
    entries.value = next
}

export function clearActiveGlossary(): void {
    entries.value = new Map()
}

export function lookupActiveGlossary(word: string): string | null {
    return entries.value.get(normalizeKey(word)) ?? null
}
