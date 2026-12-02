/**
 * Vocabulary data-quality audit (Phase 21). Complements, does not duplicate,
 * `contentValidation.ts`'s existing per-word checks (missing Persian meaning,
 * missing examples, missing example translations, duplicate words within a
 * lesson — all already enforced there as errors/warnings via `npm run
 * validate:content`). This module answers two questions that validator does
 * NOT: how many DISTINCT senses does each word actually resolve to via the
 * real `getMeanings()`, and which synonym entries are "bare" (an English
 * word with no Persian gloss at all, so `getMeanings()` correctly can't use
 * it as an extra sense) — the exact shape of the "looks single-meaning but
 * might not be" question an editor would want answered.
 *
 * Pure and self-contained (no runtime/DOM imports), same convention as
 * `contentGap.ts`/`contentCoverage.ts`, so `scripts/vocabulary-quality-report.mjs`
 * can load it directly under Node's native TypeScript support.
 */

import { getMeanings } from './vocabularyMeanings.ts'

import type { RepoContent } from './contentValidation.ts'

export interface VocabRecordInput {
    word: string
    meaning: string
    /** Already normalized: bare strings become `{word, meaning: ''}`, same as the app's real `normalizeSynonym()`. */
    synonyms: { word: string; meaning: string }[]
    examples: { english: string; persian: string }[]
    pos: string
    level: string
    courseId: string
    lessonId: string
}

export interface VocabRecordAudit {
    word: string
    courseId: string
    lessonId: string
    level: string
    pos: string
    missingPos: boolean
    meaningCount: number
    exampleCount: number
    missingExamples: boolean
    missingPersianExampleTranslation: boolean
    /** English synonym words authored with no Persian gloss — real content gap, never to be auto-translated. */
    unglossedSynonyms: string[]
}

export function auditRecord(record: VocabRecordInput): VocabRecordAudit {
    const meanings = getMeanings({ meaning: record.meaning, synonyms: record.synonyms })

    return {
        word: record.word,
        courseId: record.courseId,
        lessonId: record.lessonId,
        level: record.level,
        pos: record.pos,
        missingPos: !record.pos.trim(),
        meaningCount: meanings.length,
        exampleCount: record.examples.length,
        missingExamples: record.examples.length === 0,
        missingPersianExampleTranslation: record.examples.some(example => !example.persian.trim()),
        unglossedSynonyms: record.synonyms.filter(synonym => synonym.word && !synonym.meaning.trim()).map(synonym => synonym.word),
    }
}

export interface VocabularyQualityReport {
    totalRecords: number
    multiMeaningCount: number
    singleMeaningCount: number
    zeroMeaningCount: number
    recordsMissingExamples: number
    recordsMissingPersianExampleTranslation: number
    recordsWithUnglossedSynonyms: number
    /** Same (word, courseId, lessonId) appearing more than once — a real duplicate, not just the same headword reused across different lessons (which is normal). */
    duplicateEntries: { word: string; courseId: string; lessonId: string; count: number }[]
    posBreakdown: Record<string, number>
    missingPosCount: number
    byLevel: Record<string, { multi: number; single: number; zero: number }>
    /** Records an editor should look at — unglossed synonyms are a real content gap, never auto-filled. */
    needsEditorialReview: VocabRecordAudit[]
}

export function auditVocabulary(records: VocabRecordInput[]): VocabularyQualityReport {
    const audits = records.map(auditRecord)

    const posBreakdown: Record<string, number> = {}
    const byLevel: Record<string, { multi: number; single: number; zero: number }> = {}
    const seen = new Map<string, { word: string; courseId: string; lessonId: string; count: number }>()

    let multiMeaningCount = 0
    let singleMeaningCount = 0
    let zeroMeaningCount = 0
    let recordsMissingExamples = 0
    let recordsMissingPersianExampleTranslation = 0
    let recordsWithUnglossedSynonyms = 0
    let missingPosCount = 0

    for (const audit of audits) {
        if (audit.meaningCount > 1) multiMeaningCount++
        else if (audit.meaningCount === 1) singleMeaningCount++
        else zeroMeaningCount++

        if (audit.missingExamples) recordsMissingExamples++
        if (audit.missingPersianExampleTranslation) recordsMissingPersianExampleTranslation++
        if (audit.unglossedSynonyms.length) recordsWithUnglossedSynonyms++
        if (audit.missingPos) missingPosCount++

        const posKey = audit.pos.trim() || '(missing)'
        posBreakdown[posKey] = (posBreakdown[posKey] ?? 0) + 1

        const levelKey = audit.level.trim() || '(unlevelled)'
        const levelRow = byLevel[levelKey] ?? (byLevel[levelKey] = { multi: 0, single: 0, zero: 0 })
        if (audit.meaningCount > 1) levelRow.multi++
        else if (audit.meaningCount === 1) levelRow.single++
        else levelRow.zero++

        const key = `${audit.word.trim().toLowerCase()}::${audit.courseId}::${audit.lessonId}`
        const existing = seen.get(key)
        if (existing) existing.count++
        else seen.set(key, { word: audit.word, courseId: audit.courseId, lessonId: audit.lessonId, count: 1 })
    }

    return {
        totalRecords: records.length,
        multiMeaningCount,
        singleMeaningCount,
        zeroMeaningCount,
        recordsMissingExamples,
        recordsMissingPersianExampleTranslation,
        recordsWithUnglossedSynonyms,
        duplicateEntries: [...seen.values()].filter(entry => entry.count > 1),
        posBreakdown,
        missingPosCount,
        byLevel,
        needsEditorialReview: audits.filter(audit => audit.unglossedSynonyms.length > 0),
    }
}

/* ---------- loading real records from public/data (mirrors contentCoverage.ts's vocabularyOf(), but keeps the fields that parser drops) ---------- */

type Obj = Record<string, unknown>

const isObj = (value: unknown): value is Obj => !!value && typeof value === 'object' && !Array.isArray(value)
const arr = (value: unknown): unknown[] => (Array.isArray(value) ? value : [])
const text = (value: unknown): string => (typeof value === 'string' ? value : '')

function normalizeSynonymEntry(value: unknown): { word: string; meaning: string } {
    if (Array.isArray(value)) return { word: text(value[0]).trim(), meaning: text(value[1]).trim() }

    return { word: text(value).trim(), meaning: '' }
}

function normalizeExampleEntry(value: unknown): { english: string; persian: string } {
    if (Array.isArray(value)) return { english: text(value[0]).trim(), persian: text(value[1]).trim() }
    if (isObj(value)) return { english: text(value.english).trim(), persian: text(value.persian).trim() }

    return { english: '', persian: '' }
}

export function extractVocabRecords(content: RepoContent): VocabRecordInput[] {
    const manifest = content.json['manifest.json']
    const courses = isObj(manifest) ? arr(manifest.courses) : []
    const out: VocabRecordInput[] = []

    for (const course of courses) {
        if (!isObj(course)) continue

        const courseId = text(course.id)

        for (const lesson of arr(course.lessons)) {
            if (!isObj(lesson)) continue

            const lessonId = text(lesson.id)
            const relative = text(lesson.file).replace(/^\.\//, '')
            const list = [content.json[relative], content.json[`${courseId}/${relative}`]].find(Array.isArray) as unknown[] | undefined

            for (const entry of list ?? []) {
                if (!isObj(entry) || !text(entry.word)) continue

                out.push({
                    word: text(entry.word),
                    meaning: text(entry.meaning),
                    synonyms: arr(entry.synonyms).map(normalizeSynonymEntry),
                    examples: arr(entry.examples).map(normalizeExampleEntry).filter(example => example.english || example.persian),
                    pos: text(entry.pos),
                    level: text(entry.level),
                    courseId,
                    lessonId,
                })
            }
        }
    }

    return out
}
