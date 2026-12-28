# Active Recall Correction

## The problem

`/practice` (typed recall: shown the Persian meaning, type the English word) previously went straight from a wrong answer to a passive result card — correct answer shown, "Continue" button, no requirement to actually retrieve it again.

## The fix

### Decision logic (`src/services/recallAttempt.ts`)

Pure, unit-tested (`recallAttempt.test.ts`, 7 tests), no Vue/store dependencies — same convention as `guidedLearning.ts`/`soundLabMath.ts`.

```ts
decideRecallAttempt(isCorrect, { attemptsUsed, awaitingFinalRecall }, maxAttemptsBeforeReveal)
```

Returns one of:
- `finalize-correct` — correct on the first try or any retry, with the answer never shown. Independent success.
- `retry` — wrong, attempts remain. The answer is **not** revealed; the learner must try again.
- `finalize-wrong-then-reveal` — attempts exhausted. SRS/evidence are written **here, exactly once**, then the answer is revealed and one more typed recall is demanded.
- `record-final-recall` — the result of that post-reveal confirmation typing. Evidence-only; never writes SRS again.

### Wiring (`src/views/PracticeView.vue`)

- `MAX_ATTEMPTS_BEFORE_REVEAL = 2` — two silent wrong attempts before the answer is revealed.
- A wrong attempt within the limit shows a plain, non-punitive "Not quite — try again." message and clears the input. No correct answer, no meanings, nothing revealed.
- Once exhausted: `progressStore.recordWrong(...)` and `evidenceRecorder.recordVocabularyRecall(word, false, 'practice')` fire — this is the single SRS/evidence write for the whole item, regardless of how many attempts preceded it. The UI then shows the correct word + full `WordMeaningsBlock` (every verified meaning, not just one) inside a "type it once more to lock it in" panel, and reopens the input.
- The confirmation retype calls `checkAnswer()` again; `awaitingFinalRecall` routes it to `record-final-recall`, which calls `evidenceRecorder.recordVocabularyRecall(word, correct, 'practice', independent = false)` — **assisted**, never counted as independent mastery — and does **not** touch `wordProgress`/SRS again.
- All retry/reveal state (`attemptsUsed`, `awaitingFinalRecall`, `finalRecallCorrect`, `retryMessage`) resets per word in `next()` and on `startPractice()`.

### Evidence schema change

`useEvidenceRecorder.recordVocabularyRecall(text, correct, ctx, independent = true)` — added the `independent` parameter (previously hardcoded `true`), mirroring the existing `recordGrammar(..., independent = true)` precedent. Every pre-existing call site is unaffected (defaults to the old behavior); only the new confirmation-recall call site passes `false`.

## Live verification (Playwright, headless, no mocks)

Seeded a real hard word (`achieve`, 3 Persian senses) via `english-upgrade-word-progress` localStorage, drove `/practice?courseId=upgrade&lessonId=batch-01`:

1. Wrong answer #1 → "Not quite — try again." shown, **no** "Correct answer"/meanings anywhere in the DOM. ✅
2. Wrong answer #2 → same, still not revealed (limit is 2). ✅
3. Wrong answer #3 → forced reveal: "Here it is — type it once more to lock it in." + full 3-meaning `WordMeaningsBlock`. ✅
4. Typed "achieve" to confirm → final card: "Not quite" header (the graded outcome was wrong) + "You typed it correctly that time." + full meanings again for reference + Continue. ✅
5. **`wordProgress` localStorage read back after all of the above: `wrongAnswers: 1`** — confirms SRS wrote exactly once across 3 wrong attempts + 1 confirmation, not 4. ✅
6. Regression check: a correct first-try answer shows the "Correct" card immediately, no retry/reveal UI at all. ✅
7. Regression check: moving to the next word resets the attempt counter (fresh word didn't inherit the previous word's exhausted-attempts state). ✅
8. Zero browser console errors across all of the above.

A real bug was caught and fixed during this live pass: the "Here it is" reveal panel was missing a `!revealed` guard and briefly duplicated alongside the final feedback card. Fixed (`v-if="awaitingFinalRecall && !revealed"`), re-verified.

## What this does NOT yet cover

- `/meaning-recall` (typing Persian meanings, not English) was not given the same retry treatment this pass — it already shows the complete meaning list on reveal (confirmed in the route audit), but doesn't yet have the retry-before-reveal mechanic. The same `decideRecallAttempt()` function could be reused there without new logic; wiring it in is a follow-up, not done here to keep this change reviewable.
- Persian input normalization (RTL, ZWNJ, Arabic/Persian numeral variants) matters most for a Persian-typing exercise like `/meaning-recall`, not `/practice` (which takes English input). That normalization work is scoped to whichever future pass extends the retry mechanic to `/meaning-recall`.
