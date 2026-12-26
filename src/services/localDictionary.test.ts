import { afterEach, describe, expect, it, vi } from 'vitest'

import { clearLocalDictionaryCache, lookupLocalDictionary } from './localDictionary'

function jsonResponse(body: unknown) {
    return { ok: true, json: async () => body } as Response
}

const sample = {
    version: 1,
    entries: {
        run: ['دویدن', 'اداره کردن'],
        mouse: ['موش'],
        'a lot of': ['مقدار زیادی'],
    },
}

afterEach(() => {
    vi.unstubAllGlobals()
    clearLocalDictionaryCache()
})

describe('lookupLocalDictionary', () => {
    it('matches an exact headword', async () => {
        vi.stubGlobal('fetch', vi.fn(async () => jsonResponse(sample)))
        expect(await lookupLocalDictionary('run')).toEqual(['دویدن', 'اداره کردن'])
    })

    it('matches a phrase verbatim before trying single-word candidates', async () => {
        vi.stubGlobal('fetch', vi.fn(async () => jsonResponse(sample)))
        expect(await lookupLocalDictionary('a lot of')).toEqual(['مقدار زیادی'])
    })

    it('resolves an inflected surface form via lemma candidates', async () => {
        vi.stubGlobal('fetch', vi.fn(async () => jsonResponse(sample)))
        expect(await lookupLocalDictionary('running')).toEqual(['دویدن', 'اداره کردن'])
    })

    it('resolves an irregular plural', async () => {
        vi.stubGlobal('fetch', vi.fn(async () => jsonResponse(sample)))
        expect(await lookupLocalDictionary('mice')).toEqual(['موش'])
    })

    it('returns null for a genuine miss instead of guessing', async () => {
        vi.stubGlobal('fetch', vi.fn(async () => jsonResponse(sample)))
        expect(await lookupLocalDictionary('xenomorphism')).toBeNull()
    })

    it('fetches the dictionary only once across repeated lookups', async () => {
        const fetchMock = vi.fn(async () => jsonResponse(sample))
        vi.stubGlobal('fetch', fetchMock)

        await lookupLocalDictionary('run')
        await lookupLocalDictionary('mouse')
        await lookupLocalDictionary('running')

        expect(fetchMock).toHaveBeenCalledTimes(1)
    })

    it('degrades to a miss, not a crash, when the dictionary file is unavailable', async () => {
        vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, json: async () => ({}) }) as Response))
        expect(await lookupLocalDictionary('run')).toBeNull()
    })

    it('falls through to the reviewed app-specific overrides when the main dictionary misses', async () => {
        vi.stubGlobal('fetch', vi.fn(async (url: string) =>
            jsonResponse(url.includes('app-overrides') ? { entries: { debug: ['اشکال‌زدایی'] } } : sample)))
        expect(await lookupLocalDictionary('debug')).toEqual(['اشکال‌زدایی'])
    })

    it('still returns null when both the main dictionary and overrides miss', async () => {
        vi.stubGlobal('fetch', vi.fn(async (url: string) =>
            jsonResponse(url.includes('app-overrides') ? { entries: {} } : sample)))
        expect(await lookupLocalDictionary('xenomorphism')).toBeNull()
    })
})
