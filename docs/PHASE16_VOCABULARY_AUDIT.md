# Phase 16 Vocabulary Audit

## Repository snapshot

The audit scanned JSON vocabulary lesson arrays under `public/data` on 2026-11-27.

| Measure | Result |
|---|---:|
| Vocabulary lesson files | 372 |
| Word records | 6,858 |
| Normalized unique headwords | 5,816 |
| Headwords occurring in multiple courses/lessons | 768 |
| Records missing meaning | 0 |
| Records missing part of speech | 0 |
| Records missing examples | 0 |
| Records missing level | 0 |
| Records missing mini-context | 136 |
| Records with multiple primary Persian senses | 434 |
| Synonym records with Persian glosses | 350 |
| Persian audio files | 5,811 |
| Unique headwords with matching Persian audio | 5,811 |
| Unique headwords without matching Persian audio | 5 |

The five unmatched Persian audio names are `abstain`, `anomalous`, `delineate`,
`grandiose`, and `mercurial`. English audio is provided by the existing TTS
architecture; no static English audio corpus was assumed.

## Findings

- Duplicate headwords are expected across courses and do not automatically
  indicate duplicate senses; course and lesson identity must remain attached.
- `getMeanings()` is the authoritative meaning projection. It combines distinct
  primary senses with only synonym records that carry an authored Persian gloss.
- Persian/Arabic keyboard variants could previously survive deduplication as
  separate display meanings. Meaning identity is now normalized for comparison
  while the authored display text remains unchanged.
- Vocabulary JSON currently has no authored `collocations`,
  `relatedExpressions`, or `usage` fields. The parser and presentation model
  now support these optional fields without fabricating any content.
- Hard Words previously persisted only word, one meaning, and timestamp. Its
  existing storage is preserved and now accepts optional source context/module
  metadata for new saves; legacy entries remain valid.

## Verification boundaries

This is a structural audit. It does not certify naturalness, Persian accuracy,
or CEFR correctness for every record. Missing contextual data and the five
missing audio files require content/audio review rather than automatic guesses.
