// Usage: node scripts/vocabulary-coverage-report.mjs
// Scans every JSON string under public/data. It reports vocabulary coverage without
// inventing meanings: only authored records and the reviewed core function-word registry
// count as complete coverage.
import { writeFileSync } from 'node:fs'

import { extractVocabRecords } from '../src/services/vocabularyAudit.ts'
import { loadRepoContent } from './content-load.mjs'
import { coreVocabulary, lemmaCandidates, normalizeLookupForm, vocabularyTokens } from '../src/services/vocabularyResolver.ts'

const content = loadRepoContent()
const records = extractVocabRecords(content)
const words = records.map(record => ({
    ...record,
    word: record.word.replace(/\s*\([^)]*\)/g, '').trim(),
    synonyms: record.synonyms,
    examples: record.examples,
    miniContext: '',
}))
const vocabulary = [...words, ...coreVocabulary()]
const vocabularyIndex = new Map()
for (const word of vocabulary) {
    const key = normalizeLookupForm(word.word)
    if (key && !vocabularyIndex.has(key)) vocabularyIndex.set(key, word)
    const lemma = normalizeLookupForm(word.lemma ?? '')
    if (lemma && !vocabularyIndex.has(lemma)) vocabularyIndex.set(lemma, word)
}
const excludedKeys = /^(id|file|type|skill|cefrLevel|objectiveId|courseId|lessonId|url|audio|audioText|image|icon|sourceLang|lang)$/i
const surfaceSources = new Map()

function addString(value, path, key, context = '') {
    if (excludedKeys.test(key) || !/[A-Za-z]/u.test(value) || value.length > 20000) return
    for (const token of vocabularyTokens(value)) {
        const surface = normalizeLookupForm(token)
        if (!surface || surface.length < 2) continue
        const entry = surfaceSources.get(surface) ?? { surfaceForm: surface, sourceFile: path, contentType: path.split('/')[0] || 'root', exampleSentence: context || value, context: value, occurrences: 0 }
        entry.occurrences++
        if (!entry.exampleSentence && context) entry.exampleSentence = context
        surfaceSources.set(surface, entry)
    }
}

function walk(value, path, key = '', context = '') {
    if (typeof value === 'string') {
        addString(value, path, key, context)
        return
    }
    if (Array.isArray(value)) {
        for (const item of value) walk(item, path, key, context)
        return
    }
    if (!value || typeof value !== 'object') return
    for (const [childKey, child] of Object.entries(value)) {
        const nextContext = childKey === 'english' || childKey === 'text' || childKey === 'sentence' ? String(child) : context
        walk(child, path, childKey, nextContext)
    }
}

for (const [path, json] of Object.entries(content.json)) walk(json, path)

const complete = []
const resolvedInflections = []
const missing = []
const incomplete = []

for (const source of [...surfaceSources.values()].sort((a, b) => a.surfaceForm.localeCompare(b.surfaceForm))) {
    const candidate = lemmaCandidates(source.surfaceForm).find(item => vocabularyIndex.has(item))
    const matchedWord = candidate ? vocabularyIndex.get(candidate) : null
    const resolution = matchedWord ? { word: matchedWord, lemma: normalizeLookupForm(matchedWord.lemma ?? matchedWord.word), match: candidate === source.surfaceForm ? 'exact' : 'lemma' } : null
    if (!resolution) {
        missing.push({ ...source, suggestedLemma: lemmaCandidates(source.surfaceForm).find(candidate => vocabulary.some(word => normalizeLookupForm(word.word) === candidate)) ?? '', missingInformation: 'dictionary record and Persian meaning', reviewStatus: 'needs_review' })
        continue
    }
    const record = resolution.word
    const meanings = String(record.meaning ?? '').trim()
    const completeRecord = Boolean(meanings && String(record.pos ?? '').trim())
    if (completeRecord) complete.push(source.surfaceForm)
    else incomplete.push({ ...source, suggestedLemma: resolution.lemma, missingInformation: `${!meanings ? 'Persian meaning' : ''}${!meanings && !record.pos ? ', ' : ''}${!record.pos ? 'part of speech' : ''}`, reviewStatus: 'needs_review' })
    if (resolution.match === 'lemma' && resolution.lemma !== source.surfaceForm) resolvedInflections.push({ ...source, suggestedLemma: resolution.lemma, missingInformation: '', reviewStatus: 'unchanged' })
}

const uniqueWords = surfaceSources.size
const report = {
    generatedAt: new Date().toISOString(),
    scannedFiles: Object.keys(content.json).length,
    uniqueEnglishWords: uniqueWords,
    uniqueLemmasIdentified: new Set([...complete, ...resolvedInflections.map(item => item.suggestedLemma), ...missing.map(item => item.suggestedLemma).filter(Boolean)]).size,
    wordsWithCompletePersianMeanings: complete.length,
    inflectedFormsResolved: resolvedInflections.length,
    missingVocabularyEntries: missing.length,
    incompleteRecords: incomplete.length,
    entriesRequiringHumanReview: missing.length + incomplete.length,
    coveragePercentage: uniqueWords ? Number(((complete.length / uniqueWords) * 100).toFixed(2)) : 0,
    knownLimitations: [
        'The scan counts English tokens in JSON learning content; generated runtime AI text is not statically knowable and is tracked at lookup time.',
        'A lemma candidate is accepted only when a reviewed vocabulary record exists; suffix rules never create meanings.',
        'Translation quality still requires native-speaker review beyond the recorded corrections.',
    ],
    missing,
    incomplete,
    resolvedInflections,
}

const csv = rows => [
    ['surfaceForm', 'suggestedLemma', 'sourceFile', 'contentType', 'exampleSentence', 'context', 'missingInformation', 'reviewStatus'],
    ...rows.map(row => [row.surfaceForm, row.suggestedLemma, row.sourceFile, row.contentType, row.exampleSentence, row.context, row.missingInformation, row.reviewStatus]),
].map(row => row.map(cell => `"${String(cell ?? '').replace(/"/g, '""')}"`).join(',')).join('\n') + '\n'

const pct = value => `${value.toFixed(2)}%`
const md = [
    '# Vocabulary Coverage Report', '',
    `Generated from ${report.scannedFiles} JSON content files under \`public/data\` at ${report.generatedAt}.`, '',
    '| Metric | Count |', '| --- | ---: |',
    `| Unique English words found | ${report.uniqueEnglishWords} |`,
    `| Unique lemmas identified | ${report.uniqueLemmasIdentified} |`,
    `| Words with complete Persian meaning and part of speech | ${report.wordsWithCompletePersianMeanings} |`,
    `| Inflected forms resolved | ${report.inflectedFormsResolved} |`,
    `| Missing vocabulary entries | ${report.missingVocabularyEntries} |`,
    `| Incomplete records | ${report.incompleteRecords} |`,
    `| Entries requiring human review | ${report.entriesRequiringHumanReview} |`,
    `| Coverage | ${pct(report.coveragePercentage)} |`, '',
    '## Method', '',
    'The scan extracts tokens from all textual JSON values, then resolves each token against authored vocabulary records, reviewed core function-word records, and morphology candidates. No meaning is generated from a suffix rule.', '',
    '## Missing and incomplete data', '',
    `See [missing-vocabulary.csv](./missing-vocabulary.csv) (${report.missing.length + report.incomplete.length} rows) and [missing-vocabulary.json](./missing-vocabulary.json).`, '',
    '## Limitations', '', ...report.knownLimitations.map(item => `- ${item}`), '',
].join('\n')

writeFileSync('docs/VOCABULARY_COVERAGE_REPORT.md', md)
writeFileSync('docs/missing-vocabulary.json', JSON.stringify([...missing, ...incomplete], null, 2) + '\n')
writeFileSync('docs/missing-vocabulary.csv', csv([...missing, ...incomplete]))
console.log(md)
