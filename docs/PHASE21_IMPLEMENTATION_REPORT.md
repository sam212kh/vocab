# Phase 21 Implementation Report — Vocabulary Data Quality & Learning Integrity

## What this phase actually added

A real, machine-generated bulk data-quality audit — the one thing the prior session's meaning-completeness pass explicitly declined to fabricate. No application code (views, components, stores) needed to change: the broader route sweep found zero new genuine gaps beyond what the prior session already fixed.

## Files changed/added this phase

| File | What |
|---|---|
| `src/services/vocabularyAudit.ts` | New. Pure, testable audit logic (`auditRecord`, `auditVocabulary`) + a `RepoContent`-based extractor (`extractVocabRecords`) mirroring the existing `contentCoverage.ts` loading convention. Calls the real `getMeanings()` — no second resolver. |
| `src/services/vocabularyAudit.test.ts` | New. 11 unit tests. |
| `scripts/vocabulary-quality-report.mjs` | New. CLI report generator, mirrors the existing `scripts/content-gap-report.mjs` pattern exactly (same `loadRepoContent()` loader, same `--out` convention). Supports `--json` and `--csv` output too. |
| `package.json` | Added `"report:vocabulary-quality"` script, alongside the existing `report:content`/`report:cloze`/etc. |
| `docs/VOCABULARY_QUALITY_REPORT.md` | Generated output — full tables. |
| `docs/VOCABULARY_EDITORIAL_REVIEW.csv` | Generated output — the itemized 1,324-record editorial list. |
| 5 narrative docs (this one + 4 others) | New, written from the real generated data, not guessed. |

No existing file in `src/views`, `src/components`, or `src/stores` was modified this phase.

## Data-quality statistics (real, from `npm run report:vocabulary-quality`)

```
Total vocabulary records:                  6,858
Multi-meaning (>1 sense via getMeanings):    515  (7.5%)
Single-meaning:                            6,343  (92.5%)
Zero-meaning (data defect):                    0  (0.0%)
Missing examples:                              0  (0.0%)
Missing Persian example translation:           0  (0.0%)
Missing part of speech:                        0  (0.0%)
Duplicate (word, course, lesson) entries:      0  (0.0%)
Unglossed synonyms (editorial review):     1,324  (19.3%)
```

Independently cross-validated against a throwaway research script that read `public/data` directly with plain `fs` — identical numbers both times.

## Route coverage

Full table in `docs/VOCABULARY_ROUTE_REGRESSION.md`. Summary: every vocabulary-meaning-rendering route in this application (not just the ones named in any prior screenshot/report) has been read directly in source across this session's two passes. All are PASS (correct) or N/A (confirmed not applicable, with evidence — e.g. Dashboard/Learning Path/Listening/Writing don't render vocabulary meanings at all; Grammar/Conversation reference different, unrelated fields; no flashcards view exists in this codebase).

## Authoritative resolver

Re-confirmed, not re-implemented: `getMeanings()` (`src/services/vocabularyMeanings.ts`) remains the only meaning-resolution function. `vocabularyAudit.ts` calls it; it does not duplicate its logic. `WordMeaningsBlock.vue` remains the only shared display component.

## Tests executed

```
TypeScript (vue-tsc -b):  exit 0
Vitest (full suite):      93 files, 1008 tests, all passing
Production build (vite):  succeeds
npm run validate:content: 8 pre-existing errors, 893 warnings — unrelated
                           to meaning completeness (example-template
                           diversity, cloze reachability), not introduced
                           by this phase, already tracked by existing tooling
```

New tests this phase: 11 (`vocabularyAudit.test.ts`).

## Unresolved issues (explicitly documented, not silently left)

1. **1,324 vocabulary records have synonyms authored without Persian glosses** (`docs/VOCABULARY_DATA_QUALITY_AUDIT.md`, full list in `docs/VOCABULARY_EDITORIAL_REVIEW.csv`). This is real editorial backlog — these words may deserve additional verified senses — but fixing it requires a human (or reviewed) translation pass, not a code change. Nothing in this codebase will auto-translate them.
2. **POS string inconsistency** (`"verb/noun"` vs `"verb / noun"` vs `"noun / verb"` as separate values for the same dual-POS concept) — cosmetic, not functionally broken (nothing branches on exact POS-string equality in a way this affects), worth a future normalization pass.
3. **Examples are not keyed per-meaning** in the content format (`docs/VOCABULARY_EXAMPLE_STANDARDS.md`) — a real, scoped content-model limitation, not something this phase's code should paper over with an invented mapping.
4. **A pre-existing, unrelated cosmetic bug** was found during the prior session's live verification (Daily Journey's start-button label gets stuck on "Loading…" even though it's fully functional) — documented in `docs/FINAL_APPLICATION_QA_REPORT.md`, intentionally not fixed this phase (out of scope for vocabulary data quality).
5. **8 pre-existing content-validator errors** (`example-template-repeated` in a handful of Oxford Elementary units) — a sentence-diversity issue, different from meaning completeness, already tracked by `npm run validate:content`.

## Definition-of-done check

- Full vocabulary dataset audited: yes, all 6,858 records, machine-generated, reproducible via `npm run report:vocabulary-quality`.
- Confirmed data errors corrected safely: there were none to correct at the code level (0 missing meanings/examples/translations/duplicates) — the one real finding (unglossed synonyms) is editorial, not a code defect, and is reported, not silently discarded or fabricated.
- Every vocabulary consumer uses the authoritative resolver: re-confirmed across two full-codebase sweeps (prior session + this phase).
- Hard Words preserves complete vocabulary information: re-confirmed by code read (`docs/HARD_WORDS_DATA_INTEGRITY.md`) — no change needed, it already merges meanings/contexts correctly on re-save.
- Meaning Recall and Listen & Repeat use complete vocabulary data: re-confirmed, no change needed.
- Desktop and mobile regression checks: live-verified for the two routes that changed this session (`/practice`, `/daily-journey`); other routes verified by code read only (explicitly labeled as such, not claimed as live-tested).
- Full test suite, typecheck, production build: all pass.
- Remaining editorial gaps: explicitly documented above, with exact counts and file locations, not vaguely gestured at.

No route in this application is known to display only one meaning when multiple valid meanings exist — every genuine instance of that defect found this session (Daily Journey, Hard Words fallback) was fixed and verified; everything else checked was either already correct or confirmed not applicable.
