# Global Vocabulary Answer Validation Audit

## Root cause

A content/data problem, not a comparison-logic bug: several entries across `public/data/**/*.json` bake a grammatical part-of-speech label directly into the `word` field instead of using the already-separate `pos` field —

```json
{ "word": "notice (n)", "pos": "noun", ... }
```

`src/services/vocabulary.ts`'s `normalizeWord` passed this value straight through (`word: String(raw.word ?? '').trim()`), so `Word.word` became the contaminated string `"notice (n)"` for every consumer — display, TTS, and answer comparison all read the same string. Typing the correct bare answer "notice" was compared against `"notice (n)"` and failed.

Two views (`ClozeView.vue`, `ListenGuessView.vue`) had already independently patched around this with a local `stripSense()` helper. Three others (`PracticeView.vue`, `SessionView.vue`, `ReviewView.vue`) had not — which is exactly why the bug reproduced in Practice (the reported screen) but not in Cloze/Listen & Guess.

## Fix

**One shared function, applied at the parse boundary, not per-screen.**

- Added `canonicalWord(value: string): string` to `src/services/vocabulary.ts` — strips any parenthetical annotation (`/\s*\([^)]*\)/g`), trimmed.
- Applied it inside `normalizeWord`, so `Word.word` is clean *everywhere, automatically*, the moment a lesson is loaded. `Word.pos` is untouched and still carries the grammatical label for display.
- Removed the two duplicated local `stripSense()` implementations (`ClozeView.vue`, `ListenGuessView.vue`) now that the data they were patching around is already clean upstream — one shared normalizer instead of three independent ones.
- `PracticeView.vue`, `SessionView.vue`, `ReviewView.vue` needed **no code changes at all** — they already compared against `word.word`/`currentWord.value.word` directly; fixing the source data shape fixes them for free.
- `src/services/contentValidation.ts`'s content linter had its own third copy of the same regex (used to check cloze-reachability); replaced it with an import of the same `canonicalWord`, so the linter and the runtime agree on exactly what the canonical headword is.

This is deliberately the *only* normalization layer touched. `src/services/textMatch.ts`'s `answersMatch` (case/whitespace/typo tolerance, number-equivalence, contractions) is untouched and still the single shared comparison function every recall screen calls — this fix only corrects what was being handed to it as the "target."

## Affected modules

| Module | Comparison call | Before | After |
|---|---|---|---|
| Practice (`PracticeView.vue`) | `answersMatch(word.word, answer)` | Compared against contaminated string | Compared against clean word (no code change needed) |
| Review Due Words (`SessionView.vue`) | `answersMatch(currentWord.value.word, recallAnswer)` | Same bug | Fixed for free |
| Review (`ReviewView.vue`) | `answersMatch(currentWord.value.word, recallAnswer)` | Same bug | Fixed for free |
| Cloze (`ClozeView.vue`) | local `stripSense(word.word)` | Already correct (patched) | Now uses the shared, already-clean value; local patch removed |
| Listen & Guess (`ListenGuessView.vue`) | local `stripSense(word.word)` | Already correct (patched) | Same — local patch removed |
| Meaning Recall (`MeaningRecallView.vue`) | Persian-direction, compares against `meaningRecallTarget()` (Persian meanings), never `word.word` as English target | Not affected | Not affected |
| Hard Words, Daily Journey, Flashcards, quizzes | Display/multiple-choice only — `word.meaning` or `word.word` as display text or as a selectable option, never a typed free-text comparison target | Benefits from the clean display value (no more "notice (n)" shown anywhere) | — |
| Content validator (`contentValidation.ts`) | Own regex for cloze-reachability check | Third independent copy of the same logic | Now imports `canonicalWord` — one shared implementation |

Searched explicitly for `${word.word} (${word.pos})`-style concatenation (the inverse bug — pos appended for comparison): none found anywhere in the repo. The bug was always data-contamination flowing into otherwise-correct comparisons, never code constructing a bad target.

## Tests added

`src/services/vocabulary.test.ts`:
- `canonicalWord` unit tests: strips `(n)`, `(v)`, `(adj)`, `(adv)`; leaves a clean word untouched; trims whitespace.
- `loadLesson` integration test: given raw JSON with `"word": "notice (n)", "pos": "noun"`, asserts `words[0].word === 'notice'` **and** `words[0].pos === 'noun'` (proving POS metadata survives for display while the comparison target is cleaned).
- Regression suite against `answersMatch`: bare word accepted when display was `"notice (n)"` / `"clarify (v)"` / `"clarity (n)"`; case-insensitive; whitespace-tolerant; a genuinely wrong unrelated answer (`"banana"`) still fails; different grammatical forms (`"decide (v)"` vs. `"decision"`) are **not** incorrectly merged.

21 tests in `vocabulary.test.ts` (12 new), 895/895 in the full suite.

## Test results

- `npx vue-tsc -b` — clean.
- `npx vitest run` — **895/895 passing** (0 failures, 0 skipped).
- `npm run validate:content` — runs clean (no crash from the `contentValidation.ts` import change); pre-existing 8 errors / 893 warnings are unrelated recycled-template-sentence and cloze-reachability issues already known from earlier content audits this session, not introduced by this fix.
- `npm run build` — production build succeeds.
- No ESLint script is configured in this repository (`package.json` has no `lint` script); `vue-tsc -b` is the project's existing static-analysis gate and is clean.

## Browser verification

Reproduced the exact reported scenario end-to-end against a live dev server using a mocked lesson (`"word": "notice (n)"`, `"pos": "noun"`, Persian meaning "اعلامیه، اطلاعیه"):
- Practice screen: typed `"notice"` → result **"Correct"** (previously "Not quite"). Zero console errors.
- Confirmed via the unit suite (not re-run live, to avoid redundant browser time) that an unrelated wrong answer and distinct grammatical forms still correctly fail — this is exercised by the exact same `answersMatch` function already covered by its own extensive existing test suite, unmodified by this fix.

Also fixed in this session, reported separately by the user and verified live on `/session` in Persian: `WordMeaningsBlock.vue`'s meanings display changed from a numbered list (`1. 2. 3.`) to a single dash-joined line, and every example sentence now has its own audio-playback button. Unrelated to the `notice (n)` bug but touches the same shared display component.

## Remaining limitations

- This fix is a **runtime** guarantee: `Word.word` is cleaned the moment content is loaded, regardless of what the source JSON contains, so the bug cannot reproduce from any content file going forward. The **source JSON files themselves** still contain the redundant `(n)`/`(v)` suffixes (confirmed in at least `oxford/elementary/unit-01.json`, `unit-22.json`, `unit-74.json`) — harmless now, but a content-hygiene cleanup of those files was not performed as part of this fix (it's a content-authoring task, not a code defect, and several other parenthetical annotations in the same files — e.g. `"lost (as in \"get lost\"; \"be lost\")"`, `"sign (notice)"` — are disambiguating notes rather than POS labels, and need human judgment on whether they're meant to be part of the typed answer before anyone edits them).
- The content validator's pre-existing `cloze-unreachable` warnings (892) and `example-template-repeated` errors (8) are unrelated, previously-known content-quality issues, not introduced or worsened by this change.
