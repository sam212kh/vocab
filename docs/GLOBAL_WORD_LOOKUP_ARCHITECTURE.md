# Global Word & Phrase Lookup Architecture

## Decision

English Upgrade uses the existing app-level `GlobalVocabularyLookup` mounted by `src/App.vue`. It listens once at document level for a non-collapsed browser selection, resolves the selection through the authoritative vocabulary loader, renders the shared `WordMeaningsBlock`, and saves through the existing `HardWordButton` and Pinia `hardWords` store.

There is no per-word listener, no route-local lookup store, and no DOM translation/replacement.

## Flow

1. Desktop mouse selection or mobile text selection/long-press completes.
2. The global listener rejects editable fields, links, buttons, summaries, and other controls.
3. Selection punctuation is trimmed while internal phrase whitespace is normalized.
4. The nearest paragraph/list/article context is reduced to the sentence containing the selection.
5. `loadManifest()` and cached `loadLesson()` calls resolve the headword or an authored collocation/related expression.
6. `WordMeaningsBlock` displays all entries from `getMeanings()` plus POS, authored examples, audio, collocations, and related expressions.
7. `HardWordButton` saves all verified meanings joined in the existing `meaning` field and preserves source context. Repeated encounters merge contexts by normalized lexical key.

## Fallbacks and safety

- A selection absent from the vocabulary library shows an explicit not-found state; no Persian meaning is fabricated.
- A phrase can resolve through authored `collocations` or `relatedExpressions`; arbitrary phrase meanings are not inferred.
- Lookup closes on Escape, outside pointer down, route scroll, resize, and viewport changes, while normal selection/copy remains browser-native.
- The popover uses a bounded viewport height, internal scrolling, and visual viewport dimensions for mobile placement.

## Authoritative data

`src/services/vocabulary.ts` normalizes the published vocabulary data. `src/services/vocabularyMeanings.ts#getMeanings()` is the only meaning expansion path. It preserves every distinct primary sense and every distinct authored synonym gloss.
