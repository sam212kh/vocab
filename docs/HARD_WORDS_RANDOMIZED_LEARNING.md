# Hard Words Randomized Learning — Re-Verification

This supplements `docs/LISTEN_REPEAT_RANDOMIZATION.md` (the original implementation doc for the shuffle/priority algorithm in `src/services/hardWordsSession.ts`). This doc records a follow-up re-verification after a report that `/listen-repeat` "still isn't genuinely random."

## What was checked

1. **`ListenRepeatView.vue` hard mode.** `playableWords` (= `resolveFullHardWords()`'s output, insertion/scan order, unshuffled) is computed but the template only ever feeds it into `<HardWordsMemoryLab :words="playableWords">` when `mode === 'hard'`. The legacy lesson-style "Current Word" card with `useListenRepeat`/Play/Stop/Next is gated `mode === 'lesson'` only. **There is no reachable unshuffled hard-mode path in the current template** — `useListenRepeat(playableWords)` is still instantiated in that branch but its output is never rendered when `mode === 'hard'`.
2. **`HardWordsMemoryLab.vue`'s "Just Listen" mode** (added this session) is a deliberately separate, isolated passive player (`justListening` ref, own `v-if` block, own toggle button) — it does not shuffle by design (it's a straight-through listen mode, not a quiz), and does not interfere with the `Quick`/`Standard`/`Intensive` randomized modes, which remain driven by `session.startSession(mode)` unchanged.
3. **`useMemoryLabSession.ts`**: confirmed `Math.random` is passed to `buildSessionPool` in production, every call — no fixed/zero seed anywhere outside test files.
4. **No third implementation**: the only other hard-words-adjacent file is `src/views/HardWordsView.vue` (`/hard-words`, a flashcard-style review list, not part of the original randomization brief — it was never asked to shuffle and doesn't).

## Verdict

No regression found. The randomization engine (`shuffle`, `seededRng`, `weightedSample`, `buildSessionPool`) works as designed and is the only code path reachable from `/listen-repeat` in hard mode.

## Most likely explanation for the perception of "not random"

- **Small collections look repetitive by chance.** With 2–4 saved hard words, the number of distinct permutations (`n!`) is tiny — a handful of sessions can plausibly look non-random even with a correct, unbiased shuffle.
- **Priority-weighted selection ≠ unshuffled order.** `buildSessionPool`'s SRS-aware weighting means an overdue/high-priority word gets *selected into* a trimmed session more often across multiple sessions — but its *position within* that session is still shuffled. A learner could correctly notice "this word keeps coming up" while the actual on-screen order is genuinely randomized each time. These are two different properties and it's easy to conflate them.
- **Possible route confusion**: `/hard-words` (flashcard review) is a different screen from `/listen-repeat`'s Hard Words mode and was never in scope for this randomization work.

## If this is still observed

A concrete repro — exact hard-word list, the exact order seen across 2+ consecutive sessions — would let this be re-checked against actual evidence rather than re-guessed. The wiring was re-read end to end this pass and checked out clean both times.
