# Vocabulary Meaning Source of Truth

## The authoritative function

`getMeanings(word, max?)` in `src/services/vocabularyMeanings.ts` is the ONE place that turns a `Word`'s raw `meaning`/`synonyms` fields into the complete, de-duplicated, ordered list of Persian senses the learner should ever see.

- Splits `word.meaning` on `؛`/`;` into primary senses (`splitPrimarySenses`), preserving authoring order.
- Appends every `word.synonyms[].meaning` gloss not already covered.
- De-duplicates using a Persian-normalized key (`meaningKey`) that folds ی/ي, ک/ك variants, diacritics, and ZWNJ/whitespace differences — so two spellings of the same sense collapse to one, but genuinely distinct senses never do.
- Never invents, never truncates, never silently drops a sense. Audited this session; no bug found in the function itself — it was already correct.

```ts
export interface MeaningEntry { text: string; source: 'primary' | 'synonym' }
export function getMeanings(word: Pick<Word, 'meaning' | 'synonyms'>, max = Infinity): MeaningEntry[]
```

## The shared presentation contract

`src/components/learn/WordMeaningsBlock.vue` is the shared "what this word means" component the brief asked for. It takes `{word, meaning, pos?, synonyms?, examples?, collocations?, relatedExpressions?, usage?, showSave?, showAudio?}`, computes `getMeanings()` reactively, and renders:

- English headword + POS + audio + Hard Word save button.
- The full joined meaning list (`meanings.map(e => e.text).join(' - ')`) — never `meaning[0]`.
- Usage note, collocations, related expressions when present.
- Examples (English + Persian) in a collapsible `<details>`.

Already consumed by: `GlobalVocabularyLookup.vue`, `VocabularyPopover.vue`, `SpeakingPracticeView.vue`, `HardWordsView.vue` (enriched path), `ReadingView.vue` (resolved path), `MeaningRecallView.vue`, `PracticeView.vue`, `ReviewView.vue`, `SessionView.vue`, and — as of this pass — the Daily Journey retrieval reveal (`JourneyView.vue`).

**Rule going forward:** no new route should hand-roll meaning display. Either use `WordMeaningsBlock` directly, or call `getMeanings()` yourself and render the full array — never `.meaning` or `.synonyms[0]` alone for anything the learner is meant to be taught.

## A real data-model limitation (not a code bug)

`Example[]` is a flat array on `Word`, not keyed per-meaning. There is no authored association between "meaning #2" and "example #2" in the source JSON. `WordMeaningsBlock` and every route show all examples alongside all meanings rather than pretending a false association exists — this is honest given the actual content, not a gap to silently "fix" by inventing a mapping the data doesn't support.

## Single-meaning words are not automatically defective

Several fields in the content legitimately hold ONE Persian value by design, not by truncation:

- `ReadingVocabularyItem.meaning` (`src/types/reading.ts`) is an **English** gloss (e.g. `"commute" → "to travel regularly between home and work"`); `.persian` is the one real translation. There's no synonyms array in this content type at all — nothing is being hidden.
- A `Word` whose `meaning` has no `؛`/`;` and whose `synonyms` is empty genuinely has one verified sense. `getMeanings()` correctly returns a 1-item array in that case; that is correct output, not a bug to "fix" into inventing more.
