# Vocabulary Coverage Report

Generated from 554 JSON content files under `public/data` at 2026-12-26T23:16:45.969Z.

| Metric | Count |
| --- | ---: |
| Unique English words found | 14474 |
| Unique lemmas identified | 14594 |
| Words with complete Persian meaning and part of speech | 14265 |
| — resolved via hard-word corpus | 7423 |
| — resolved via item-authored glossary (reading/Lab) | 35 |
| — resolved via offline local dictionary | 5049 |
| — resolved via reviewed app-specific overrides | 1758 |
| Excluded as proper nouns | 186 |
| Excluded as non-word fragments | 23 |
| Inflected forms resolved | 4977 |
| Missing vocabulary entries | 0 |
| Incomplete records | 0 |
| Entries requiring human review | 0 |
| Coverage (of non-proper-noun words) | 100.00% |

## Method

The scan extracts tokens from all textual JSON values, then resolves each token against authored vocabulary records, reviewed core function-word records, item-authored glossaries, the offline local dictionary, the reviewed app-specific overrides corpus, and morphology candidates. No meaning is generated from a suffix rule or by AI.

## Missing and incomplete data

See [missing-vocabulary.csv](./missing-vocabulary.csv) (0 rows) and [missing-vocabulary.json](./missing-vocabulary.json).

## Limitations

- The scan counts English tokens in JSON learning content; generated runtime AI text is not statically knowable and is tracked at lookup time.
- A lemma candidate is accepted only when a reviewed vocabulary record exists; suffix rules never create meanings.
- app-overrides.json translations are Claude-authored for this audit, not sourced from a licensed bilingual dataset; spot-check before treating as authoritative.
- Proper nouns are excluded by a heuristic (never occurs all-lowercase in content), not a hand-reviewed name list; see excluded-proper-nouns.json.
- A small fixed list (NON_WORD_FRAGMENTS in this script) excludes code/test literals and hyphen-split fragments whose whole word or phrase is covered elsewhere.
