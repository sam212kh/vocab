import { describe, expect, it } from 'vitest'

import { resolveExpressionMeanings, visibleModules } from './labExpressions'

import type { LabExpression, LabModuleManifest } from '../types/engineeringLab'
import type { Word } from '../types/vocabulary'

const authored = (over: Partial<LabExpression> = {}): LabExpression => ({
    id: 'x', english: 'There is a trade-off here', context: '', contextPersian: '', meaningSource: 'authored',
    meanings: ['یک مبادله وجود دارد', 'یک بده‌بستان هست'], reviewed: true, examples: [], ...over,
})

const word = { word: 'bottleneck', meaning: 'گلوگاه؛ تنگنا', synonyms: [{ word: 'choke point', meaning: 'نقطهٔ گرفتگی' }] } as unknown as Word

describe('resolveExpressionMeanings', () => {
    it('keeps every authored meaning', async () => {
        const result = await resolveExpressionMeanings(authored())

        expect(result).toMatchObject({ status: 'ok', source: 'authored', unreviewed: false })
        expect(result.status === 'ok' && result.meanings).toEqual(['یک مبادله وجود دارد', 'یک بده‌بستان هست'])
    })

    it('hides unreviewed glosses unless preview is on, and labels them', async () => {
        const draft = authored({ reviewed: false })

        expect(await resolveExpressionMeanings(draft)).toEqual({ status: 'unavailable', reason: 'unreviewed' })
        expect(await resolveExpressionMeanings(draft, { allowUnreviewed: true })).toMatchObject({ status: 'ok', unreviewed: true })
    })

    it('resolves library words with all senses, never copying', async () => {
        const result = await resolveExpressionMeanings(authored({ meaningSource: 'library', libraryWord: 'bottleneck', meanings: undefined }), { lookup: async () => word })

        expect(result.status === 'ok' && result.meanings).toEqual(['گلوگاه', 'تنگنا', 'نقطهٔ گرفتگی'])
    })

    it('reports a missing library word instead of guessing', async () => {
        const result = await resolveExpressionMeanings(authored({ meaningSource: 'library', libraryWord: 'zzz' }), { lookup: async () => null })

        expect(result).toEqual({ status: 'unavailable', reason: 'not-in-library' })
    })

    it('reports missing meanings', async () => {
        expect(await resolveExpressionMeanings(authored({ meanings: [] }))).toEqual({ status: 'unavailable', reason: 'missing' })
    })
})

describe('visibleModules', () => {
    const modules = [
        { id: 'a', status: 'live', file: 'a.json' },
        { id: 'b', status: 'planned', file: 'b.json' },
        { id: 'c', status: 'live' },
    ] as LabModuleManifest[]

    it('shows only live modules with content to learners', () => {
        expect(visibleModules(modules, false).map(m => m.id)).toEqual(['a'])
    })

    it('preview adds planned modules that have a file', () => {
        expect(visibleModules(modules, true).map(m => m.id)).toEqual(['a', 'b'])
    })
})
