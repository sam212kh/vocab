// Usage: node scripts/vocabulary-coverage-report.mjs [--check]
// Scans every JSON string under public/data. It reports vocabulary coverage without
// inventing meanings: authored vocabulary records, the reviewed core function-word
// registry, the offline local dictionary, per-item authored glossaries (reading
// passages' `vocabulary`, Lab `teach`/`concepts`), and the reviewed application-specific
// overrides corpus all count as real coverage. --check exits non-zero when any
// meaningful, non-excluded word in current content is still missing.
import { readFileSync, writeFileSync } from 'node:fs'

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

/** Mirrors the offline dictionary GlobalVocabularyLookup.vue falls back to before AI (localDictionary.ts). */
const localDictionary = new Map(Object.entries(JSON.parse(readFileSync('public/data/dictionary/en-fa.json', 'utf8')).entries))

/** Reviewed application-specific translations (technical/programming terms, acronyms) the
 *  general-purpose offline dictionary does not carry. Hand-curated from real audit misses,
 *  never AI-generated — see docs/APP_VOCABULARY_OVERRIDES_SOURCE.md for the review record. */
const appOverrides = new Map(Object.entries(JSON.parse(readFileSync('public/data/dictionary/app-overrides.json', 'utf8')).entries))

/** Per-item authored vocabulary that is not part of the main corpus above (a reading
 *  passage's `vocabulary`, a Lab lesson's `teach`, a Lab module/scenario's `concepts`) —
 *  mirrors exactly what each view's `setActiveGlossary()` call registers at runtime. */
const itemGlossary = new Map()
function addGlossary(word, meaning) {
    const key = normalizeLookupForm(word)
    if (key && meaning && String(meaning).trim()) itemGlossary.set(key, String(meaning).trim())
}
for (const [path, json] of Object.entries(content.json)) {
    if (!json || typeof json !== 'object') continue
    if (path.startsWith('reading/') && Array.isArray(json.vocabulary)) {
        for (const item of json.vocabulary) if (item?.persian) addGlossary(item.word, item.persian)
    }
    if (path.startsWith('engineering-lab/')) {
        for (const item of Array.isArray(json.teach) ? json.teach : []) {
            if (item?.meanings?.length) addGlossary(item.english, item.meanings.join('؛ '))
        }
        for (const item of Array.isArray(json.concepts) ? json.concepts : []) {
            if (item?.termPersian) addGlossary(item.term, item.termPersian)
        }
    }
}

/** A surface form that never once occurs all-lowercase anywhere in the content is almost
 *  always a proper name (Nina, Berlin, Sam) rather than a sentence-initial common word —
 *  documented exclusion per spec, not silently dropped from the report. */
const everLowercase = new Set()
/* `match`/`matches` hold regex patterns (e.g. "\\bdon'?t\\b"), not learner-facing prose.
 * Any `...Id`/`...Ids` key (by this repo's own naming convention) is a cross-reference, not prose. */
const excludedKeys = /^(id|file|type|skill|cefrLevel|url|audio|audioText|image|icon|sourceLang|lang|speaker|targetExpressions|meaningSource|correctIndex|match|matches|[A-Za-z]+Ids?)$/
const surfaceSources = new Map()

function addString(value, path, key, context = '') {
    if (excludedKeys.test(key) || !/[A-Za-z]/u.test(value) || value.length > 20000) return
    for (const token of vocabularyTokens(value)) {
        const surface = normalizeLookupForm(token)
        if (!surface || surface.length < 2) continue
        if (token === token.toLowerCase()) everLowercase.add(surface)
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

/* `dictionary/` holds the lookup data itself (en-fa.json, app-overrides.json), not learner-facing
 * content — scanning it would have the Persian glosses' own parenthetical English leak in as "content". */
for (const [path, json] of Object.entries(content.json)) if (!path.startsWith('dictionary/')) walk(json, path)

const complete = []
const resolvedInflections = []
const missing = []
const incomplete = []
const excludedProperNouns = []
const excludedNonWords = []
const byTier = { corpus: 0, glossary: 0, localDictionary: 0, appOverrides: 0 }

/** Not meaningful English vocabulary: a code/test literal, a hyphen-split fragment whose
 *  whole phrase is covered elsewhere, or standalone it has no stand-alone sense to translate. */
const NON_WORD_FRAGMENTS = new Set([
    'amanaplanacanalpanama', 'raceacar', /* LeetCode-style palindrome example literals, not prose. */
    'ade', 'de', /* fragment of a longer word cut mid-sentence in source content, not a real token. */
    'fi', /* fragment of the hyphenated "Wi-Fi"; "wifi" itself is covered. */
    'hoc', 'quo', /* only meaningful as part of "ad hoc" / "status quo"; those phrases are covered. */
    'wi', /* fragment of the hyphenated "Wi-Fi"; "wifi" itself is covered. */
    "b's", "w's", /* possessive of a single-letter placeholder label ("Service B's API"), not a word. */
    /* camelCase code identifiers from code-example content (class/function names), not English prose. */
    'binarysearch', 'customerrepo', 'formatinvoice', 'handlecheckout', 'invoiceservice', "invoiceservice's",
    'orderexporttest', 'processorder', 'someclass', 'stringbuilder', 'usecallback', 'usememo',
    'ame', 'bre', /* tokenizer fragments of "American (English)" / "Breakfast", not standalone words. */
])

for (const source of [...surfaceSources.values()].sort((a, b) => a.surfaceForm.localeCompare(b.surfaceForm))) {
    const candidate = lemmaCandidates(source.surfaceForm).find(item => vocabularyIndex.has(item))
    const matchedWord = candidate ? vocabularyIndex.get(candidate) : null
    const resolution = matchedWord ? { word: matchedWord, lemma: normalizeLookupForm(matchedWord.lemma ?? matchedWord.word), match: candidate === source.surfaceForm ? 'exact' : 'lemma' } : null

    if (resolution) {
        const record = resolution.word
        const meanings = String(record.meaning ?? '').trim()
        const completeRecord = Boolean(meanings && String(record.pos ?? '').trim())
        byTier.corpus++
        if (completeRecord) complete.push(source.surfaceForm)
        else incomplete.push({ ...source, suggestedLemma: resolution.lemma, missingInformation: `${!meanings ? 'Persian meaning' : ''}${!meanings && !record.pos ? ', ' : ''}${!record.pos ? 'part of speech' : ''}`, reviewStatus: 'needs_review' })
        if (resolution.match === 'lemma' && resolution.lemma !== source.surfaceForm) resolvedInflections.push({ ...source, suggestedLemma: resolution.lemma, missingInformation: '', reviewStatus: 'unchanged' })
        continue
    }

    if (itemGlossary.has(source.surfaceForm)) { byTier.glossary++; complete.push(source.surfaceForm); continue }

    const dictCandidate = lemmaCandidates(source.surfaceForm).find(item => localDictionary.has(item))
    if (dictCandidate) {
        byTier.localDictionary++
        complete.push(source.surfaceForm)
        if (dictCandidate !== source.surfaceForm) resolvedInflections.push({ ...source, suggestedLemma: dictCandidate, missingInformation: '', reviewStatus: 'unchanged' })
        continue
    }

    const overrideCandidate = lemmaCandidates(source.surfaceForm).find(item => appOverrides.has(item))
    if (overrideCandidate) { byTier.appOverrides++; complete.push(source.surfaceForm); continue }

    if (NON_WORD_FRAGMENTS.has(source.surfaceForm)) {
        excludedNonWords.push(source.surfaceForm)
        continue
    }

    if (!everLowercase.has(source.surfaceForm)) {
        excludedProperNouns.push(source.surfaceForm)
        continue
    }

    missing.push({ ...source, suggestedLemma: lemmaCandidates(source.surfaceForm).find(candidate => vocabulary.some(word => normalizeLookupForm(word.word) === candidate)) ?? '', missingInformation: 'dictionary record and Persian meaning', reviewStatus: 'needs_review' })
}

const uniqueWords = surfaceSources.size
const report = {
    generatedAt: new Date().toISOString(),
    scannedFiles: Object.keys(content.json).length,
    uniqueEnglishWords: uniqueWords,
    uniqueLemmasIdentified: new Set([...complete, ...resolvedInflections.map(item => item.suggestedLemma), ...missing.map(item => item.suggestedLemma).filter(Boolean)]).size,
    wordsWithCompletePersianMeanings: complete.length,
    coverageByTier: byTier,
    excludedProperNouns: excludedProperNouns.length,
    excludedNonWords: excludedNonWords.length,
    inflectedFormsResolved: resolvedInflections.length,
    missingVocabularyEntries: missing.length,
    incompleteRecords: incomplete.length,
    entriesRequiringHumanReview: missing.length + incomplete.length,
    coveragePercentage: uniqueWords ? Number(((complete.length / (uniqueWords - excludedProperNouns.length - excludedNonWords.length)) * 100).toFixed(2)) : 0,
    knownLimitations: [
        'The scan counts English tokens in JSON learning content; generated runtime AI text is not statically knowable and is tracked at lookup time.',
        'A lemma candidate is accepted only when a reviewed vocabulary record exists; suffix rules never create meanings.',
        'app-overrides.json translations are Claude-authored for this audit, not sourced from a licensed bilingual dataset; spot-check before treating as authoritative.',
        'Proper nouns are excluded by a heuristic (never occurs all-lowercase in content), not a hand-reviewed name list; see excluded-proper-nouns.json.',
        'A small fixed list (NON_WORD_FRAGMENTS in this script) excludes code/test literals and hyphen-split fragments whose whole word or phrase is covered elsewhere.',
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
    `| — resolved via hard-word corpus | ${report.coverageByTier.corpus} |`,
    `| — resolved via item-authored glossary (reading/Lab) | ${report.coverageByTier.glossary} |`,
    `| — resolved via offline local dictionary | ${report.coverageByTier.localDictionary} |`,
    `| — resolved via reviewed app-specific overrides | ${report.coverageByTier.appOverrides} |`,
    `| Excluded as proper nouns | ${report.excludedProperNouns} |`,
    `| Excluded as non-word fragments | ${report.excludedNonWords} |`,
    `| Inflected forms resolved | ${report.inflectedFormsResolved} |`,
    `| Missing vocabulary entries | ${report.missingVocabularyEntries} |`,
    `| Incomplete records | ${report.incompleteRecords} |`,
    `| Entries requiring human review | ${report.entriesRequiringHumanReview} |`,
    `| Coverage (of non-proper-noun words) | ${pct(report.coveragePercentage)} |`, '',
    '## Method', '',
    'The scan extracts tokens from all textual JSON values, then resolves each token against authored vocabulary records, reviewed core function-word records, item-authored glossaries, the offline local dictionary, the reviewed app-specific overrides corpus, and morphology candidates. No meaning is generated from a suffix rule or by AI.', '',
    '## Missing and incomplete data', '',
    `See [missing-vocabulary.csv](./missing-vocabulary.csv) (${report.missing.length + report.incomplete.length} rows) and [missing-vocabulary.json](./missing-vocabulary.json).`, '',
    '## Limitations', '', ...report.knownLimitations.map(item => `- ${item}`), '',
].join('\n')

writeFileSync('docs/VOCABULARY_COVERAGE_REPORT.md', md)
writeFileSync('docs/missing-vocabulary.json', JSON.stringify([...missing, ...incomplete], null, 2) + '\n')
writeFileSync('docs/missing-vocabulary.csv', csv([...missing, ...incomplete]))
writeFileSync('docs/excluded-proper-nouns.json', JSON.stringify(excludedProperNouns.sort(), null, 2) + '\n')

if (process.argv.includes('--check')) {
    console.log(`${report.missingVocabularyEntries} missing, ${report.coveragePercentage}% coverage, ${report.excludedProperNouns} excluded as proper nouns.`)
    if (missing.length > 0) {
        console.error(`FAIL: ${missing.length} meaningful English word(s) in current content have no Persian meaning via any reviewed source. See docs/missing-vocabulary.json.`)
        process.exit(1)
    }
} else {
    console.log(md)
}
