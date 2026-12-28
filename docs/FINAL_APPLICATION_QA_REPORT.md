# Final Application QA Report — Vocabulary Accuracy, Daily Journey, Listen & Repeat, Active Recall, Lesson Progression

Scope note: this report covers the master-task items actually worked in this pass — Priority 0 (meaning completeness), Priority 1 (Daily Journey), Priority 2 (Hard Words randomization re-check), Priority 3 (active recall correction), and Priority 4 (lesson progression). It does not cover unrelated areas of the repo (grammar curriculum content, exercise engine) that were not touched or re-verified in this pass.

## 1. Root cause of incomplete Persian meanings

Two independent, real causes found (not assumed):

1. **Daily Journey** (`src/services/journeyContent.ts`): `RetrievalItem.persian` was assigned the raw `word.meaning` string, with `word.synonyms` discarded entirely at construction time. The post-answer reveal in `JourneyView.vue` then displayed **zero** Persian meaning content — not even the one it had, let alone the full set.
2. **Hard Words unenriched fallback** (`src/views/HardWordsView.vue`): when a saved hard word couldn't be resolved to full lesson content, the raw `meaning` string was shown without ever running it through `getMeanings()`'s multi-sense splitting.

Everywhere else audited (see `docs/VOCABULARY_GLOBAL_ROUTE_AUDIT.md`) already routed through the authoritative function correctly.

## 2. The authoritative vocabulary data source

`getMeanings()` in `src/services/vocabularyMeanings.ts` — audited and found correct, not changed. Full detail in `docs/VOCABULARY_MEANING_SOURCE_OF_TRUTH.md`.

## 3. Components/routes that previously discarded meanings

- `journeyContent.ts` → `JourneyView.vue` (Daily Journey) — fixed.
- `HardWordsView.vue` unenriched fallback — fixed.
- Two items initially flagged by the audit turned out to be **false positives** on inspection of the actual data shape (`ReadingView.vue`'s glossary list uses an English-gloss field, not a truncated Persian one; `PracticeView.vue`'s recap row is a deliberate single-line `truncate` preview, not a teaching moment) — left unchanged, documented in the route audit so they aren't re-flagged later.

## 4. How meanings are now rendered consistently

`src/components/learn/WordMeaningsBlock.vue` is the shared contract. Daily Journey's reveal now uses it directly (`JourneyView.vue`), matching every other PASS route. `RetrievalItem`/`IntroItem` (`src/types/journey.ts`) now carry optional `synonyms`/`example` fields so the data survives from `journeyContent.ts`/`journeyPlanner.ts` through to the view.

## 5–7. Vocabulary records audited / complete / missing

Not bulk-counted — see `docs/VOCABULARY_CONTENT_QUALITY_REPORT.md` for why (this was a code-path audit, not a content-enumeration pass; fabricating a count here would violate the no-assumed-results rule). The specific defects found and fixed are enumerated above and in the route audit, with file:line evidence, not a statistical sample.

## 8. How Listen & Repeat randomization works

Re-verified, no regression: `/listen-repeat` hard mode exclusively renders `HardWordsMemoryLab`, which uses real `Math.random` via `buildSessionPool`/`shuffle` in `src/services/hardWordsSession.ts`. Full detail and the most likely explanation for a false "not random" perception: `docs/HARD_WORDS_RANDOMIZED_LEARNING.md`.

## 9. How wrong-answer correction works

`/practice`: up to 2 silent retries (answer never shown), then one forced reveal + mandatory confirmation retype before continuing. SRS/evidence write exactly once per word regardless of attempt count; the confirmation retype is recorded as assisted (`independent: false`), never counted as independent mastery. Full detail, including the exact live-verification trace: `docs/ACTIVE_RECALL_CORRECTION.md`.

## 10. How lesson completion and next-lesson selection work

`src/services/guidedLearning.ts`'s `lessonComplete()`/`nextGuidedStep()` gate on real evidence across `learn → practice → meaning-recall`; `findNextLesson()` (extracted this pass, newly tested) picks the next lesson from the real course manifest, returning `null` (not a guessed fallback) at a course boundary or on a stale lesson id. No bug found in the mechanism; the one real gap (zero test coverage for cross-lesson advancement) is closed. Full detail: `docs/LESSON_COMPLETION_AND_PROGRESSION.md`.

## 11. Test results

```
TypeScript (vue-tsc -b):  exit 0, no errors
Vitest (full suite):      92 files, 997 tests, all passing
Production build (vite): exit 0, built in 5.27s
```

New tests added this pass: `recallAttempt.test.ts` (7), `guidedLearning.test.ts` +5 (`findNextLesson`), `journeyPlanner.test.ts` +1 (meaning/example forwarding into Daily Journey intro items).

## 12. Browser verification results

Live Playwright runs (headless Chromium, real dev server, real seeded localStorage data — not mocked):

- **Daily Journey retrieval reveal** (the exact complaint — a word with 3 meanings showing only 1): seeded a due word (`achieve`), started a real journey, landed on a `vocab-retrieval` activity, submitted a deliberately wrong answer. Reveal showed "Correct answer: achieve" **and** the full `WordMeaningsBlock` with all 3 Persian meanings ("به دست آوردن - موفق شدن - انجام دادن") plus a Save-word control and an expandable Examples section — screenshot captured and visually confirmed. Zero console errors.
- **Practice active-recall flow**: 3 wrong attempts → retry messages, no reveal → forced reveal with full 3-meaning `WordMeaningsBlock` → confirmation retype → final card. `wordProgress` read back from localStorage confirmed `wrongAnswers: 1` (not 3+), proving SRS wrote exactly once. Correct-first-try and per-word attempt-counter-reset regression checks also passed. Zero console errors.
- A real rendering bug (duplicated reveal panel in Practice) was caught by this live pass — a type-checker/unit-test-only verification would have missed it — and fixed.
- Earlier in this engagement (Hard Words Memory Lab / Sound Lab work): Just Listen mode, Sound Lab's three tone types (continuous/isochronic/ambient) and their conditional UI were also live-verified on both 1280px desktop and 390px mobile viewports, zero console errors.

### Unrelated bug found during this verification (noted, not fixed — out of scope)

While driving Daily Journey's start screen, its "Start today's journey" button's **text label** gets stuck permanently showing "Loading your first activity…" even after `loading.value` genuinely becomes `false` (confirmed via temporary diagnostic logging, reverted after diagnosis — the `finally` block's `loading.value = false` does execute). The button remains fully clickable and functionally correct throughout (clicking it starts the journey normally regardless of the label) — this is a cosmetic label-only reactivity glitch in `JourneyView.vue`'s start button, pre-existing and unrelated to any change made this pass (confirmed by reading the only two writers of `loading.value` in the file, both correct). Flagged for a future pass rather than fixed here, since it's outside today's five priorities and non-blocking.

## 13. Remaining known limitations

- `/meaning-recall` does not yet have the same retry-before-reveal mechanic as `/practice`; it already shows complete meanings on reveal (no truncation bug there), but wiring `decideRecallAttempt()` into it is a reasonable, low-risk follow-up not done this pass.
- Persian input normalization (RTL, ZWNJ, Arabic/Persian numeral variants) for a retry flow was not implemented because the one retry flow built this pass (`/practice`) takes **English** input — this becomes relevant if/when `/meaning-recall`'s Persian-typing exercise gets the same treatment.
- No bulk vocabulary-content audit tool was built (see item 5–7 above) — recommended as explicit future work, not fabricated as already done.
- This report does not cover grammar curriculum content or the exercise engine — out of scope for this pass, not re-verified.

## Route-by-route checklist

| Route | Status | Verified by |
|---|---|---|
| `/daily-journey` (Daily Journey) | **PASS** (fixed) | Code read + typecheck + test + **live Playwright run** (full meaning reveal confirmed, screenshot captured) |
| `/practice` | **PASS** (fixed) | Code read + typecheck + test + **live Playwright run** |
| `/listen-repeat` (Hard Words mode) | **PASS** (re-verified, no change) | Code read across two independent passes |
| `/hard-words` | **PASS** (fixed, fallback case) | Code read + typecheck + test |
| `/meaning-recall`, `/review`, `/session`, Global Lookup, Vocabulary Popover, Speaking Practice | **PASS** (pre-existing, re-confirmed) | Code read |
| `/reading` | **PASS** (resolved path) / **N/A** (unresolved path — different field semantics, not a defect) | Code read |
| Lesson completion / next-lesson (`LessonView.vue`, `CourseView.vue`) | **PASS** (no bug found; test gap closed) | Code read + new unit tests |
| `/conversation`, `/grammar` | **N/A** — not vocabulary-`Word`-backed | Code read, confirmed false positive |

No route above is marked PASS without having been read directly; "PASS (re-confirmed)" rows were already correct before this session and are listed for completeness, not re-claimed as new work.
