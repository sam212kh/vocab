import { describe, expect, it } from 'vitest'

import { auditRecord, auditVocabulary } from './vocabularyAudit'
import type { VocabRecordInput } from './vocabularyAudit'

function record(overrides: Partial<VocabRecordInput> = {}): VocabRecordInput {
    return {
        word: 'achieve',
        meaning: 'به دست آوردن',
        synonyms: [],
        examples: [{ english: 'She achieved her goal.', persian: 'او به هدفش رسید.' }],
        pos: 'verb',
        level: 'Intermediate',
        courseId: 'upgrade',
        lessonId: 'batch-01',
        ...overrides,
    }
}

describe('auditRecord', () => {
    it('counts multiple meanings via the real getMeanings(), not a reimplementation', () => {
        const audit = auditRecord(record({
            meaning: 'شفافیت',
            synonyms: [{ word: 'clearness', meaning: 'روشنی' }, { word: 'precision', meaning: 'دقت' }],
        }))

        expect(audit.meaningCount).toBe(3)
    })

    it('a genuine single-meaning word is not flagged as missing anything', () => {
        const audit = auditRecord(record())

        expect(audit.meaningCount).toBe(1)
        expect(audit.missingExamples).toBe(false)
        expect(audit.missingPersianExampleTranslation).toBe(false)
        expect(audit.unglossedSynonyms).toEqual([])
    })

    it('flags a bare-string synonym (no Persian gloss) as needing editorial review, never fabricates a translation', () => {
        const audit = auditRecord(record({
            synonyms: [{ word: 'assign', meaning: '' }, { word: 'distribute', meaning: '' }],
        }))

        expect(audit.unglossedSynonyms).toEqual(['assign', 'distribute'])
        // The bare synonyms contribute nothing — meaning count stays at the one real sense.
        expect(audit.meaningCount).toBe(1)
    })

    it('a synonym with a real Persian gloss is NOT flagged, and does contribute a sense', () => {
        const audit = auditRecord(record({
            synonyms: [{ word: 'accomplish', meaning: 'انجام دادن' }],
        }))

        expect(audit.unglossedSynonyms).toEqual([])
        expect(audit.meaningCount).toBe(2)
    })

    it('flags missing examples and missing Persian example translations separately', () => {
        expect(auditRecord(record({ examples: [] })).missingExamples).toBe(true)
        expect(auditRecord(record({ examples: [{ english: 'Text.', persian: '' }] })).missingPersianExampleTranslation).toBe(true)
    })

    it('flags a missing part of speech', () => {
        expect(auditRecord(record({ pos: '' })).missingPos).toBe(true)
        expect(auditRecord(record({ pos: '  ' })).missingPos).toBe(true)
    })
})

describe('auditVocabulary — aggregate report', () => {
    it('tallies multi/single/zero-meaning counts correctly', () => {
        const report = auditVocabulary([
            record({ word: 'achieve' }), // single
            record({ word: 'clarity', meaning: 'شفافیت', synonyms: [{ word: 'clearness', meaning: 'روشنی' }] }), // multi
            record({ word: 'empty-case', meaning: '', synonyms: [] }), // zero
        ])

        expect(report.totalRecords).toBe(3)
        expect(report.singleMeaningCount).toBe(1)
        expect(report.multiMeaningCount).toBe(1)
        expect(report.zeroMeaningCount).toBe(1)
    })

    it('a single-meaning word is never automatically counted as a defect', () => {
        const report = auditVocabulary([record()])

        expect(report.singleMeaningCount).toBe(1)
        expect(report.recordsMissingExamples).toBe(0)
        expect(report.recordsWithUnglossedSynonyms).toBe(0)
    })

    it('detects a genuine duplicate (same word, course, lesson) without flagging the same headword in a different lesson', () => {
        const report = auditVocabulary([
            record({ word: 'achieve', lessonId: 'batch-01' }),
            record({ word: 'achieve', lessonId: 'batch-01' }), // true duplicate
            record({ word: 'achieve', lessonId: 'batch-02' }), // same word, different lesson — not a duplicate
        ])

        expect(report.duplicateEntries).toHaveLength(1)
        expect(report.duplicateEntries[0]).toMatchObject({ word: 'achieve', lessonId: 'batch-01', count: 2 })
    })

    it('breaks POS and level down correctly, including missing values', () => {
        const report = auditVocabulary([
            record({ pos: 'verb', level: 'Intermediate' }),
            record({ pos: 'noun', level: 'Intermediate' }),
            record({ pos: '', level: '' }),
        ])

        expect(report.posBreakdown).toEqual({ verb: 1, noun: 1, '(missing)': 1 })
        expect(report.missingPosCount).toBe(1)
        expect(report.byLevel['Intermediate']).toEqual({ multi: 0, single: 2, zero: 0 })
        expect(report.byLevel['(unlevelled)']).toEqual({ multi: 0, single: 1, zero: 0 })
    })

    it('needsEditorialReview lists exactly the records with an unglossed synonym, no more no less', () => {
        const flagged = record({ word: 'allocate', synonyms: [{ word: 'assign', meaning: '' }] })
        const clean = record({ word: 'achieve' })

        const report = auditVocabulary([flagged, clean])

        expect(report.needsEditorialReview).toHaveLength(1)
        expect(report.needsEditorialReview[0].word).toBe('allocate')
    })
})
