# Phase 24 — Vocabulary Meaning & Recovery Audit

Generated from the actual files under public/data by scripts/vocabulary-meaning-recovery-audit.mjs. Static content analysis does not fabricate or auto-approve Persian translations.

## Actual counts

| Metric | Count |
|---|---:|
| Vocabulary records inspected | 6858 |
| Unique word/lemma pairs | 5818 |
| Complete meaning records | 6858 |
| Incomplete meaning records | 0 |
| Records requiring linguistic review | 1324 |
| Missing Persian example translations | 0 |
| Duplicate records | 0 |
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
