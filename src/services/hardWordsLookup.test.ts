import { afterEach, describe, expect, it, vi } from 'vitest'

import { clearVocabularyIndexCache, resolveFullHardWords } from './hardWordsLookup'
import { clearVocabularyCache } from './vocabulary'
import type { Manifest } from '../types/vocabulary'

function jsonResponse(body: unknown) {
    return { ok: true, json: async () => body } as Response
}

const notFoundResponse = { ok: false, json: async () => ({}) } as Response

/** Wraps a lesson-fetch mock so the index request (checked first) always misses,
 *  exercising the full-scan fallback these tests are written against. */
function withNoVocabularyIndex(lessonFetch: (url: string) => Promise<Response>) {
    return (url: string) => (url.includes('vocabulary-index.json') ? Promise.resolve(notFoundResponse) : lessonFetch(url))
}

const manifest: Manifest = {
    version: 1,
    courses: [
        {
            id: 'upgrade',
            title: 'English Upgrade',
            lessons: [
                { id: 'batch-01', title: 'Batch 1', file: './batch-01.json', type: 'batch' },
                { id: 'batch-02', title: 'Batch 2', file: './batch-02.json', type: 'batch' },
            ],
        },
    ],
}

afterEach(() => {
    vi.unstubAllGlobals()
    clearVocabularyCache()
    clearVocabularyIndexCache()
})

describe('resolveFullHardWords', () => {
    it('returns nothing to fetch for an empty saved-words list (no network calls)', async () => {
        const fetchMock = vi.fn()
        vi.stubGlobal('fetch', fetchMock)

        const result = await resolveFullHardWords([], manifest)

        expect(result).toEqual({ found: [], unmatched: [] })
        expect(fetchMock).not.toHaveBeenCalled()
    })

    it('matches a saved word found in the vocabulary library, case/whitespace-insensitively', async () => {
        vi.stubGlobal('fetch', vi.fn().mockImplementation(withNoVocabularyIndex((url: string) => {
            if (url.includes('batch-01')) {
                return Promise.resolve(jsonResponse([{ word: 'obtain', meaning: 'به دست آوردن', examples: [] }]))
            }
            return Promise.resolve(jsonResponse([]))
        })))

        const result = await resolveFullHardWords(['  Obtain  '], manifest)

        expect(result.found).toHaveLength(1)
        expect(result.found[0].word).toBe('obtain')
        expect(result.unmatched).toEqual([])
    })

    it('reports a saved word with no matching lesson as unmatched, without fabricating a Word for it', async () => {
        vi.stubGlobal('fetch', vi.fn().mockImplementation(withNoVocabularyIndex(() =>
            Promise.resolve(jsonResponse([{ word: 'obtain', meaning: 'x', examples: [] }])))))

        const result = await resolveFullHardWords(['not-a-real-vocabulary-entry'], manifest)

        expect(result.found).toEqual([])
        expect(result.unmatched).toEqual(['not-a-real-vocabulary-entry'])
    })

    it('stops fetching once every target has been found (does not scan remaining lessons unnecessarily)', async () => {
        const fetchMock = vi.fn().mockImplementation(withNoVocabularyIndex((url: string) => {
            if (url.includes('batch-01')) return Promise.resolve(jsonResponse([{ word: 'obtain', meaning: 'x', examples: [] }]))
            return Promise.resolve(jsonResponse([]))
        }))
        vi.stubGlobal('fetch', fetchMock)

        const manyLessonManifest: Manifest = {
            version: 1,
            courses: [{
                id: 'upgrade',
                title: 'English Upgrade',
                lessons: Array.from({ length: 20 }, (_, i) => ({
                    id: `batch-${String(i + 1).padStart(2, '0')}`,
                    title: `Batch ${i + 1}`,
                    file: `./batch-${String(i + 1).padStart(2, '0')}.json`,
                    type: 'batch' as const,
                })),
            }],
        }

        await resolveFullHardWords(['obtain'], manyLessonManifest)

        // With concurrency 16 and the match in the first lesson, only the first batch of 16 should
        // ever be fetched, plus the one index-lookup request this test deliberately misses.
        expect(fetchMock.mock.calls.length).toBeLessThanOrEqual(17)
    })

    it('one lesson failing to load does not prevent matching a word found in another lesson', async () => {
        vi.stubGlobal('fetch', vi.fn().mockImplementation(withNoVocabularyIndex((url: string) => {
            if (url.includes('batch-01')) return Promise.resolve(notFoundResponse)
            if (url.includes('batch-02')) return Promise.resolve(jsonResponse([{ word: 'achieve', meaning: 'x', examples: [] }]))
            return Promise.resolve(jsonResponse([]))
        })))

        const result = await resolveFullHardWords(['achieve'], manifest)

        expect(result.found.map(w => w.word)).toEqual(['achieve'])
        expect(result.unmatched).toEqual([])
    })

    it('duplicate saved entries (same word twice) do not produce duplicate found results', async () => {
        vi.stubGlobal('fetch', vi.fn().mockImplementation(withNoVocabularyIndex(() =>
            Promise.resolve(jsonResponse([{ word: 'obtain', meaning: 'x', examples: [] }])))))

        const result = await resolveFullHardWords(['obtain', 'obtain', 'OBTAIN'], manifest)

        expect(result.found).toHaveLength(1)
    })

    describe('with a vocabulary index available', () => {
        function withIndex(index: Record<string, { courseId: string; lessonId: string }[]>, lessonFetch: (url: string) => Promise<Response>) {
            return (url: string) => (
                url.includes('vocabulary-index.json')
                    ? Promise.resolve(jsonResponse({ version: 1, index }))
                    : lessonFetch(url)
            )
        }

        it('fetches only the lesson the index points to, not every lesson', async () => {
            const fetchMock = vi.fn().mockImplementation(withIndex(
                { obtain: [{ courseId: 'upgrade', lessonId: 'batch-02' }] },
                (url: string) => Promise.resolve(jsonResponse(
                    url.includes('batch-02') ? [{ word: 'obtain', meaning: 'x', examples: [] }] : []
                ))
            ))
            vi.stubGlobal('fetch', fetchMock)

            const result = await resolveFullHardWords(['obtain'], manifest)

            expect(result.found.map(w => w.word)).toEqual(['obtain'])
            // One request for the index, one for the single lesson it named — never batch-01.
            expect(fetchMock.mock.calls.some(call => String(call[0]).includes('batch-01'))).toBe(false)
            expect(fetchMock.mock.calls.length).toBe(2)
        })

        it('resolves an inflected surface form via the lemma the index was built on', async () => {
            vi.stubGlobal('fetch', vi.fn().mockImplementation(withIndex(
                { invent: [{ courseId: 'upgrade', lessonId: 'batch-01' }] },
                () => Promise.resolve(jsonResponse([{ word: 'invent', meaning: 'x', examples: [] }]))
            )))

            const result = await resolveFullHardWords(['invented'], manifest)

            expect(result.found.map(w => w.word)).toEqual(['invent'])
        })

        it('reports unmatched without ever scanning the full library when the index has no entry', async () => {
            const fetchMock = vi.fn().mockImplementation(withIndex({}, () => Promise.resolve(jsonResponse([]))))
            vi.stubGlobal('fetch', fetchMock)

            const result = await resolveFullHardWords(['not-a-real-vocabulary-entry'], manifest)

            expect(result.unmatched).toEqual(['not-a-real-vocabulary-entry'])
            // Only the index request itself — no lesson files fetched at all.
            expect(fetchMock.mock.calls.length).toBe(1)
        })
    })
})
