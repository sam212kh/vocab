# Vocabulary Coverage Report

Generated from 491 JSON content files under `public/data` at 2026-12-03T13:23:11.182Z.

| Metric | Count |
| --- | ---: |
| Unique English words found | 13201 |
| Unique lemmas identified | 6734 |
| Words with complete Persian meaning and part of speech | 6734 |
| Inflected forms resolved | 2717 |
| Missing vocabulary entries | 6467 |
| Incomplete records | 0 |
| Entries requiring human review | 6467 |
| Coverage | 51.01% |

## Method

The scan extracts tokens from all textual JSON values, then resolves each token against authored vocabulary records, reviewed core function-word records, and morphology candidates. No meaning is generated from a suffix rule.

## Missing and incomplete data

See [missing-vocabulary.csv](./missing-vocabulary.csv) (6467 rows) and [missing-vocabulary.json](./missing-vocabulary.json).

## Limitations

- The scan counts English tokens in JSON learning content; generated runtime AI text is not statically knowable and is tracked at lookup time.
- A lemma candidate is accepted only when a reviewed vocabulary record exists; suffix rules never create meanings.
- Translation quality still requires native-speaker review beyond the recorded corrections.
