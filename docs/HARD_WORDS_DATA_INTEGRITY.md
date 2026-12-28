# Hard Words Data Integrity (Phase 21)

Code-read audit of the full save → store → resolve → display pipeline in `src/stores/hardWords.ts`, `src/components/vocabulary/HardWordButton.vue`, and `src/services/hardWordsLookup.ts`. No changes were needed to the save/store layer — it already satisfies every requirement below. The one real gap found and fixed (the unenriched-fallback raw-meaning display) was already handled in the prior session's pass; this doc re-confirms the mechanism end to end.

## Saving — no interruption, no duplicates, no lost context

`HardWordButton.vue` calls `hardWordsStore.toggleWord(word, meaning, source)` — a synchronous local store mutation. It never navigates away, blocks, or interrupts whatever the learner is doing (`src/components/vocabulary/HardWordButton.vue:21-25`).

**Every meaning, not just the first, is saved**: `HardWordButton.vue:23` — `props.meanings?.length ? props.meanings.join('؛ ') : props.meaning`. Every caller that already resolved the full `getMeanings()` list (via `WordMeaningsBlock`) passes the complete array; it gets joined with `؛` before storage, so the saved `HardWord.meaning` string itself encodes every sense — `getMeanings()`/`splitPrimarySenses()` correctly re-splits it back out on display.

**Duplicate prevention**: `isHardWord()` (`hardWords.ts:63-69`) normalizes the word before comparing, so "Achieve", "achieve ", and "ACHIEVE" are the same entry. `addWord()` (`hardWords.ts:71-92`) checks this before ever pushing a new record.

**Re-saving the same word from a different place never loses data**: `addWord()`'s existing-entry branch (`hardWords.ts:74-81`) calls `mergeMeanings()` (union of both meaning strings, deduplicated by normalized key, `؛`-joined — `hardWords.ts:154-165`) and `mergeSources()` (union of every `context`/`contexts` seen so far, deduplicated — `hardWords.ts:139-151`). **This directly satisfies "a saved word must not lose its meanings when transferred between learning modules"**: saving "achieve" from a lesson that only showed one sense, then later from a route that showed all three, results in all three being merged in, not overwritten.

## Resolving — the enrichment pipeline

`resolveFullHardWords()` (`src/services/hardWordsLookup.ts`) turns the store's plain `{word, meaning}` records into full `Word` objects (real `pos`/`synonyms`/`examples`) by matching against every lesson in the library, concurrently, stopping once every saved word is matched. A word that can't be matched (saved from a reading/listening passage rather than the vocabulary library, or the underlying content changed) is reported as `unmatched`, never silently dropped.

## Display — enriched and fallback paths

- **Enriched** (`currentEnrichedWord` resolved): `HardWordsView.vue` renders `WordMeaningsBlock` with the real `Word`'s full `synonyms`/`examples` — every meaning, correctly.
- **Unenriched fallback** (word not resolvable): fixed this session — now calls `getMeanings({ meaning: currentWord.meaning, synonyms: [] })` instead of showing the raw saved string, so a `؛`-joined multi-sense string (from the merge logic above) still splits and displays correctly even without a matched `Word` record.

## Phrases vs. single words

`HardWord.word` is just a string — the save path makes no structural distinction between a single word and a multi-word phrase/expression; both flow through the same normalize/merge/resolve pipeline. `resolveFullHardWords()`'s matching also checks `collocations`/`relatedExpressions` on each lesson `Word`, so a saved phrase can still resolve to a full record if it matches one of those fields, not just the headword.

## What this phase changed vs. what it confirmed

- **Changed** (prior session, re-confirmed working now): `HardWordsView.vue`'s unenriched fallback now runs `getMeanings()` instead of showing a raw string.
- **Confirmed, not changed**: duplicate prevention, context preservation, meaning-merging-on-resave, and the enrichment pipeline were all already correct on inspection — no code change was needed or made to `hardWords.ts`, `HardWordButton.vue`, or `hardWordsLookup.ts` this phase.
