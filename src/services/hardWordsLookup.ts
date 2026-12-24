import { loadLesson } from './vocabulary'
import type { LessonManifest, Manifest, Word } from '../types/vocabulary'
import { coreVocabulary, lemmaCandidates, resolveVocabularyWord } from './vocabularyResolver'

/**
 * The one authoritative way to turn saved Hard Words (plain
 * `{word, meaning}` records — see stores/hardWords.ts) into full `Word`
 * objects with real pos/examples/synonyms/audio. Previously each screen
 * either duplicated an inline, fully-sequential scan of EVERY lesson in
 * EVERY course (ListenRepeatView — 372 individual network requests, one at
 * a time, just to find a handful of saved words) or skipped enrichment
 * entirely (HardWordsView — fast, but no examples/pos/synonyms to show).
 *
 * This fetches lessons CONCURRENTLY in bounded batches and stops as soon as
 * every saved word has been matched, instead of always walking the full
 * library. A saved word that can't be matched (e.g. it was saved from a
 * reading/listening passage rather than the vocabulary library, or the
 * underlying lesson content has since changed) is reported as `unmatched`
 * rather than silently dropped — callers decide how to explain that to the
 * learner instead of this function guessing.
 */

export interface HardWordsLookupResult {
    /** Full Word objects for every saved hard word that could be matched, in no particular order. */
    found: Word[]
    /** The saved `word` strings (lowercased, trimmed) that no lesson in the library matched. */
    unmatched: string[]
}

const LESSON_FETCH_CONCURRENCY = 16

interface VocabularyIndexFile {
    version: number
    index: Record<string, { courseId: string; lessonId: string }[]>
}

let indexPromise: Promise<VocabularyIndexFile | null> | null = null

/** Clears the in-memory vocabulary-index cache. Exposed for tests that need each case to hit a fresh fetch mock. */
export function clearVocabularyIndexCache(): void {
    indexPromise = null
}

/** `public/data/vocabulary-index.json`, built by `npm run build:vocabulary-index` — maps a
 *  normalized word/lemma/expression straight to the lesson(s) that contain it, so a lookup
 *  can fetch just those lessons instead of scanning the whole 372-lesson library. */
function isVocabularyIndexFile(value: unknown): value is VocabularyIndexFile {
    return !!value && typeof value === 'object' && typeof (value as VocabularyIndexFile).index === 'object'
}

function loadVocabularyIndex(): Promise<VocabularyIndexFile | null> {
    indexPromise ??= fetch('/data/vocabulary-index.json')
        .then(response => (response.ok ? response.json() : null))
        .then(body => (isVocabularyIndexFile(body) ? body : null))
        .catch(() => null)

    return indexPromise
}

function matchLessonWords(words: Word[], targets: ReadonlySet<string>, foundByKey: Map<string, Word>): void {
    for (const word of words) {
        const expressions = [
            ...(word.collocations ?? []),
            ...(word.relatedExpressions ?? []),
        ].map(value => value.trim().toLowerCase())

        for (const target of targets) {
            if (foundByKey.has(target)) continue
            const resolved = resolveVocabularyWord(target, [word])
            if (resolved) foundByKey.set(target, resolved.word)
            else if (expressions.includes(target)) foundByKey.set(target, word)
        }
    }
}

export async function resolveFullHardWords(
    savedWords: readonly string[],
    manifest: Manifest
): Promise<HardWordsLookupResult> {
    const targets = new Set(savedWords.map(word => word.trim().toLowerCase()).filter(Boolean))

    if (!targets.size) return { found: [], unmatched: [] }

    const foundByKey = new Map<string, Word>()

    // Core vocabulary is in-memory and free — resolve against it before paying
    // for any network fetch, instead of only falling back to it once the full
    // (network-bound) lesson library has already been scanned and come up empty.
    for (const target of targets) {
        const resolved = resolveVocabularyWord(target, coreVocabulary())
        if (resolved) foundByKey.set(target, resolved.word)
    }

    // Indexed fast path: resolve the exact lesson(s) a remaining target lives in and fetch
    // only those, instead of scanning every lesson in every course. The index is built from
    // this same content (`npm run check:content` keeps it honest), so when it loads
    // successfully it is treated as exhaustive — a target it doesn't know about is reported
    // unmatched rather than triggering a full scan anyway, which would defeat the point.
    const indexFile = targets.size > foundByKey.size ? await loadVocabularyIndex() : null

    if (indexFile) {
        const locations = new Map<string, LessonManifest>()
        const lessonsById = new Map<string, LessonManifest>(
            manifest.courses.flatMap(course => course.lessons.map(lesson => [`${course.id}:${lesson.id}`, lesson]))
        )

        for (const target of targets) {
            if (foundByKey.has(target)) continue
            for (const candidate of lemmaCandidates(target)) {
                for (const location of indexFile.index[candidate] ?? []) {
                    const key = `${location.courseId}:${location.lessonId}`
                    const lesson = lessonsById.get(key)
                    if (lesson) locations.set(key, lesson)
                }
            }
        }

        if (locations.size) {
            const results = await Promise.all(
                [...locations.values()].map(async lesson => {
                    try {
                        return await loadLesson(lesson)
                    } catch (err) {
                        console.error(`Failed to load ${lesson.id}:`, err)
                        return []
                    }
                })
            )

            for (const words of results) matchLessonWords(words, targets, foundByKey)
        }

        const unmatched = [...targets].filter(key => !foundByKey.has(key))
        return { found: [...foundByKey.values()], unmatched }
    }

    // Fallback: the index failed to load (offline, bad deploy, etc.) — fall back to the
    // original full-library scan rather than reporting everything unmatched.
    const allLessons = foundByKey.size >= targets.size ? [] : manifest.courses.flatMap(course => course.lessons)

    for (let start = 0; start < allLessons.length; start += LESSON_FETCH_CONCURRENCY) {
        const batch = allLessons.slice(start, start + LESSON_FETCH_CONCURRENCY)

        const results = await Promise.all(
            batch.map(async lesson => {
                try {
                    return await loadLesson(lesson)
                } catch (err) {
                    console.error(`Failed to load ${lesson.id}:`, err)
                    return []
                }
            })
        )

        for (const words of results) matchLessonWords(words, targets, foundByKey)

        if (foundByKey.size >= targets.size) break
    }

    const unmatched = [...targets].filter(key => !foundByKey.has(key))

    return { found: [...foundByKey.values()], unmatched }
}
