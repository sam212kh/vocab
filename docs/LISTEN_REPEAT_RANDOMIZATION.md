# Listen & Repeat Randomization (Hard Words mode)

## The problem

The old hard-mode playback iterated the resolved hard-words array in
whatever order `resolveFullHardWords()` happened to return it — in
practice, insertion/scan order, which is predictable and makes the first
word (and the overall sequence) memorizable rather than actually testing
recall.

## The algorithm (`src/services/hardWordsSession.ts`)

### `shuffle<T>(items, rng)`

Standard Fisher-Yates, O(n), unbiased. Never sorts by any word property
— sorting would just trade one predictable order for another.

### `seededRng(seed)`

A tiny deterministic PRNG (mulberry32), exported specifically so tests
can inject reproducible "randomness" (the brief's "deterministic random
injection for testing" requirement) without ever touching `Math.random`
in production code paths. Default everywhere else is `Math.random`.

### `weightedSample(items, weightOf, count, rng)`

Roulette-wheel sampling WITHOUT replacement. Used only to decide WHICH
words get selected into a trimmed session — never to decide their final
on-screen order (that's always reshuffled afterward). This is how SRS
priority is honored without making the sequence predictable: a
high-priority (very overdue) word is more likely to be chosen for a
5-word Quick session out of 40 saved hard words, but once chosen, it
could land anywhere in that session's order.

### `buildSessionPool(entries, count, rng)`

The actual session builder:

1. **Collection fits the session size** (`entries.length <= count`) —
   every word is used, just reshuffled. No trimming logic needed, no
   status mixing needed (there's nothing to choose between).
2. **Collection is larger than the session size** — words are grouped by
   SRS status (`new` / `learning` / `reviewing` / `mastered` / `unknown`
   for words with no SRS record at all), and the session draws from
   EVERY present bucket (weighted by priority within each bucket) before
   topping up to the requested count from whatever's left. This directly
   implements "mix words with different difficulty and review status" —
   a 10-word session out of 40 saved words (20 new, 20 mastered) will
   never be all-new or all-mastered by chance alone.
3. The final selection is shuffled, always, as the last step.

### Session sizes (`SESSION_MODE_WORD_COUNT`)

```
quick: 5, standard: 10, intensive: 15
```

With fewer than two hard words, `buildSessionPool` naturally returns
whatever exists (0 or 1) — `useMemoryLabSession.startSession` special-
cases `hardWords.length <= 1` to skip straight to a plain shuffle (no
status-bucket logic needed for a single word), so the "fewer than two
hard words" case the brief calls out explicitly never crashes or behaves
oddly.

## Delayed Repetition (`src/services/memoryLabQueue.ts`)

A separate, equally pure module. `createQueue`/`current`/`advance` are a
minimal array+pointer reducer. `requeueDelayed(state, item, keyOf, gap)`:

- Computes an insert position at least `gap` slots past the current one
  (default gap = 3) — "later in the session, not immediately next."
- Clamps to the end of the queue instead of throwing if there isn't
  `gap` room left.
- Tracks a `requeued` set so the SAME word is never requeued twice in one
  session (repeated difficulty on the same pass is stalling, not
  spacing).

`useMemoryLabSession.recordSelfAssessment` only calls this when
`mode === 'intensive'` and the assessment is `'difficult'` or `'forgot'`
— Quick and Standard sessions never grow mid-session, matching their
"short, focused" and "balanced" framing in the mode picker.

## Technique rotation and SRS priority don't fight each other

Priority-weighted selection decides WHICH words are in the session;
`pickTechnique` (see `docs/HARD_WORDS_MEMORY_LAB.md`) decides HOW each
occurrence is presented, keyed off the word's own last self-assessment
and the occurrence's position in the (already-shuffled) queue — neither
reads the other's internals, so there's no risk of priority leaking into
a predictable technique pattern or vice versa.

## "Just Listen" is intentionally exempt from this algorithm

`HardWordsMemoryLab.vue` also offers a passive "Just listen — no steps,
no quizzes" mode, reusing `useListenRepeat` (the same lesson-mode
continuous-playback composable from `ListenRepeatView.vue` — English x3,
then every Persian meaning in order) directly over the full, unshuffled
hard-words list. It deliberately does **not** go through
`buildSessionPool`/`weightedSample`: there's no recall step and nothing
graded, so there's no "predictable order" to guard against — the learner
asked for exactly this, the old straight-through listening behavior.
Next/Previous move through the list manually; Play/Stop control the
continuous loop.

## Test coverage

`hardWordsSession.test.ts` — shuffle correctness (same multiset, actually
reorders, doesn't mutate input), weighted sampling (respects weight
ratios across many draws, never duplicates, never over- or under-
returns), `buildSessionPool` (full-set passthrough-and-shuffle, no
duplicates when trimming, mixes statuses, empty/singleton collections,
different seeds produce different orders).

`memoryLabQueue.test.ts` — requeue never lands immediately next, actually
brings the word back, never requeues twice, clamps at the end of the
queue instead of throwing.
