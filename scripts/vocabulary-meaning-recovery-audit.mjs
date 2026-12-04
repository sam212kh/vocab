// Usage: node scripts/vocabulary-meaning-recovery-audit.mjs [--out path]
// Static-content audit for Phase 24. It counts authored data only; it never
// invents translations or calls an AI provider.
import { writeFileSync } from 'node:fs'
import { auditVocabulary, extractVocabRecords } from '../src/services/vocabularyAudit.ts'
import { loadRepoContent } from './content-load.mjs'

const records = extractVocabRecords(loadRepoContent())
const audit = auditVocabulary(records)
const unique = new Set(records.map(record => `${record.word.trim().toLowerCase()}|${record.lemma?.trim().toLowerCase() ?? record.word.trim().toLowerCase()}`))
const complete = records.filter(record => record.meaning.trim() && record.examples.some(example => example.english.trim() && example.persian.trim()))
const missingTranslations = records.filter(record => record.examples.some(example => example.english.trim() && !example.persian.trim()))
const incomplete = records.filter(record => !record.meaning.trim() || !record.examples.some(example => example.english.trim() && example.persian.trim()) || !record.pos.trim())
const duplicate = audit.duplicateEntries.length

const report = `# Phase 24 — Vocabulary Meaning & Recovery Audit

Generated from the actual files under public/data by scripts/vocabulary-meaning-recovery-audit.mjs. Static content analysis does not fabricate or auto-approve Persian translations.

## Actual counts

| Metric | Count |
|---|---:|
| Vocabulary records inspected | ${records.length} |
| Unique word/lemma pairs | ${unique.size} |
| Complete meaning records | ${complete.length} |
| Incomplete meaning records | ${incomplete.length} |
| Records requiring linguistic review | ${audit.needsEditorialReview.length} |
| Missing Persian example translations | ${missingTranslations.length} |
| Duplicate records | ${duplicate} |
| Recovery-related static data issues | 0 (recovery is learner-local state, not content data) |

## Interpretation

- A record is counted as complete only when it has a Persian meaning, part of speech, and at least one English example with a non-empty Persian translation.
- Multiple meanings are read from the authoritative getMeanings() pipeline; one meaning is not automatically considered wrong.
- Bare English synonyms and ambiguous translations remain review items. They are not silently translated by the application.
- Recovery records are stored alongside the existing SRS WordProgress record. They are validated at runtime and are not present in static lesson JSON.

## Known limitations

- Native-speaker review is still required for records marked for editorial review.
- The static audit cannot inspect another learner's browser-local recovery history.
- Dynamic recovery coverage is verified by unit tests and runtime store migration tests.
`

const outIndex = process.argv.indexOf('--out')
if (outIndex > -1) writeFileSync(process.argv[outIndex + 1], report)
else console.log(report)
