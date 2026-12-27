# Engineering Lab — Natural Persian Question Translations

## Problem

`check[]` (multiple-choice) items had only `explanationPersian`, shown after answering. The English `prompt` and `options[]` had no Persian at all, so a learner who couldn't parse the English question had no way to understand what was being asked before answering.

## What changed

- `src/types/exercise.ts`: `MultipleChoiceExercise` gained `promptPersian?`, `promptClarificationPersian?` (optional, non-answer-revealing example for hard questions), and `optionsPersian?` (parallel array to `options`).
- `src/components/exercise/ExercisePlayer.vue`: renders, by default (no extra click), in this order — English prompt, Persian prompt translation (`lang="fa"`, RTL), optional clarification box, then each English option with its Persian translation directly underneath. Added `choiceOptionsPersian` computed alongside the existing `choiceOptions`.
- `public/data/engineering-lab/**`: hand-authored `promptPersian`/`optionsPersian` for all 84 existing `multiple-choice` check items across 27 files (3 communication + 24 technical). Translations are natural/explanatory, not literal — e.g. the Big-O "combine two passes" question reuses the exact natural-translation + clarification wording from the task spec. Grammar-pattern-recognition items (communication track) get plain, faithful Persian glosses since the distinguishing feature there is English grammar itself, not meaning. Pure complexity-notation options (`O(n)`, `O(log n)`, ...) get a short Persian gloss of what the notation means rather than a no-op "translation".

## Scope cuts (documented, not silently omitted)

- Only `multiple-choice` check items were translated (84/84, 100%). `fill-blank` check items (49) were left out — they're sentence-completion exercises (`before`/`after` around a blank), not free-standing questions, and the spec's own worked examples are all MCQ-style conceptual/interview questions.
- No AI-gateway fallback/caching was built for content that might lack `promptPersian` in the future. Current content has 100% hand-authored coverage, so there is no live gap to fill; building speculative AI-translation infrastructure for hypothetical future content was judged out of scope for this pass. If AI-generated Engineering Lab questions are added later, this is the next piece needed.
- No new automated test file was added for `ExercisePlayer.vue` (it had zero existing unit tests before this change). Verified instead via two real-browser Playwright runs (see below) plus the full existing suite (123 files / 1306 tests, unaffected).

## Verification performed

- `npx vue-tsc -b` — clean.
- `npx vitest run` — 123 files / 1306 tests passing (no regressions).
- `node` script confirmed all 84 multiple-choice items have `promptPersian` set and `optionsPersian` with length matching `options`.
- All 68 `engineering-lab` JSON files still parse; `npm run validate:content` — 0 errors.
- Real headless-Chromium (Playwright), mobile viewport: `/engineering-lab/algo-two-pointers` Check tab — English prompt, Persian translation, and Persian option translations all rendered correctly, RTL for Persian/LTR for English, no answer leakage.
- Same, `/engineering-lab/algo-complexity-bigo` Check tab — confirmed the optional clarification box renders between the Persian translation and the options, visually distinct (gray background), without revealing the correct option.

## Remaining limitation

Listening/reading-comprehension exercise types (which reuse the same `choiceOptions` rendering path) were not given a Persian-translation authoring pass in this change — only `MultipleChoiceExercise` gained the `promptPersian`/`optionsPersian` fields. Extending the same fields to those types would be a direct follow-up if needed.
