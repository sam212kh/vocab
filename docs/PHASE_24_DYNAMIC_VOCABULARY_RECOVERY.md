# Phase 24 — Dynamic Vocabulary Recovery

## Implemented architecture

Recovery is an additive field on the existing persisted `WordProgress` SRS record. There is no second vocabulary database, recovery store, or SRS algorithm. A failed `/session` recall is keyed by the canonical lemma and retains the displayed surface form, meaning, examples, session/source context, timestamps, and attempt history.

The lifecycle is:

`needs_review → in_progress → recovered` (or `scheduled_review` when the existing SRS schedule is due again).

Assisted playback is recorded separately and cannot mark a word recovered. Only an explicit independent retrieval result can transition a record to `recovered`; historical mistakes remain persisted.

## Session integration

`SessionView.vue` continues to use the existing deterministic SRS/evidence calls. On an incorrect or blank answer it additionally calls `recordRecoveryFailure`. Correct answers call `recordRecoveryAttempt(..., independent=true, correct=true)` so an existing recovery item is removed from the active list without deleting its history. Lemma-backed words such as `proved` and `negotiations` share one canonical record.

## Listen & Repeat integration

The existing Listen & Repeat view now has a Recovery mode. It resolves active recovery lemmas through the existing `resolveFullHardWords` content lookup, preserves their surface form, prioritizes repeated/recent mistakes, and removes recovered records from the active pool. Lesson and Hard Words modes remain intact.

## Meaning quality

`WordMeaningsBlock` renders every verified sense as a separate Persian list item and shows a review warning rather than silently rendering a blank example translation. The existing `getMeanings()` service remains authoritative; no synonym or translation is fabricated.

Persian answer normalization now handles Arabic/Persian Yeh and Kaf, diacritics, ZWNJ, punctuation, spacing, and equivalent authored meaning strings through `meaningAnswerMatches`.

## Migration

The existing `english-upgrade-word-progress` repository was bumped from version 1 to version 2. Old records are normalized defensively and continue to load unchanged; recovery is optional and absent for existing records. No learning progress or SRS schedule is reset.

## Verification

- `npm run report:vocabulary-recovery` generates `docs/VOCABULARY_MEANING_AND_RECOVERY_AUDIT.md` from actual `public/data` records.
- Phase 24 regression tests cover Persian normalization, canonical deduplication, assisted attempts, independent recovery, and repeated failures.
- `npm run typecheck` passes.

## Known limitations

- The static content audit identifies records requiring linguistic review but does not auto-approve translations.
- Recovery depends on the canonical content being available in the manifest; unmatched learner-local records remain in SRS history and are not fabricated.
- Full browser automation requires the app server and its content/audio endpoints running; unit/type verification must not be presented as browser verification.
