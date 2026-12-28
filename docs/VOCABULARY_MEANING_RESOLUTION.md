# Vocabulary Meaning Resolution (Phase 21)

This extends `docs/VOCABULARY_MEANING_SOURCE_OF_TRUTH.md` (written in an earlier pass) with what Phase 21 specifically re-confirmed and added.

## The one authoritative resolver, re-confirmed

`getMeanings(word: Pick<Word, 'meaning' | 'synonyms'>, max?): MeaningEntry[]` in `src/services/vocabularyMeanings.ts` remains the single resolver. Nothing in Phase 21 introduced a second implementation — `src/services/vocabularyAudit.ts` (new this phase) imports and calls the real function; it does not reimplement meaning-splitting or de-duplication logic anywhere.

```
getMeanings({ meaning, synonyms }) ->
  1. split `meaning` on ؛/; into primary senses (authoring order preserved)
  2. append each synonym's `meaning` gloss, skipping empty ones
  3. de-duplicate via a Persian-normalized key (ی/ي, ک/ك, diacritics, ZWNJ, whitespace folded)
  4. never invents, never truncates, never reorders
```

## Every vocabulary-rendering consumer, re-swept this phase

A fresh sweep (separate from the prior session's route audit) specifically checked routes not previously examined: `DashboardView.vue`, `LearningPathView.vue`, `ListeningView.vue`, `WritingView.vue`, `GrammarView.vue`, `ConversationView.vue`, and searched the whole `src/` tree for any "flashcard"-style component. Result:

| Route | Verdict | Why |
|---|---|---|
| Dashboard, Learning Path, Listening, Writing | **N/A** | Zero matches for `.meaning`/`getMeanings`/`primaryMeaning` in any of these — none of them render a vocabulary word's Persian meaning at all. |
| Grammar (`pattern.meaning`) | **False positive** | `GrammarPattern.meaning` (`types/grammar.ts`) is a grammar-rule description string ("used to express regret"), not vocabulary senses. No `synonyms` field exists on that type. |
| Conversation (`item.meaning`/`item.meaningPersian`) | **False positive** | AI-generated session-summary "useful expressions" — not `Word` objects, no synonyms data exists for them. |
| Flashcards | **Doesn't exist** | Searched for "flashcard"/"flash-card"/"CardDeck" across `src/views` and `src/components` — zero hits. Not a route in this application. |

Combined with the prior session's confirmed PASS list (Listen & Repeat, Hard Words, Listen & Guess, Practice, Review, Session, Meaning Recall, Reading-resolved, Global Lookup, Vocabulary Popover, Speaking Practice, Daily Journey), **every actual vocabulary-meaning consumer in this codebase has now been read directly and verified** — not assumed correct because it "uses a shared component."

## Legacy format handling

`normalizeSynonym()` (`src/services/vocabulary.ts:98-107`) already handles both the pair format (`[english, persian]`) and the legacy bare-string format safely — a bare string becomes `{word, meaning: ''}` rather than crashing or guessing. `getMeanings()` then correctly skips the empty-meaning synonym. This is exactly how the 1,324 "unglossed synonym" records from the bulk audit are handled: safely, not silently fabricated, not crashing — just correctly contributing zero extra senses until an editor adds the missing gloss.

## Missing/partial data handling

- A word with no `synonyms` array at all → treated as `[]`, same as an explicitly empty array.
- A word whose `meaning` field is an empty string → `getMeanings()` returns `[]` for that record (the bulk audit confirms this never actually happens in the real dataset — 0 zero-meaning records — because `validate:content` already fails the build on a missing Persian meaning before this point).
- A synonym entry missing its second element → `value[1] ?? ''` → treated as unglossed, never `undefined`-crashes.

## Non-negotiables honored

- No second meaning-resolution implementation was created. `vocabularyAudit.ts` calls `getMeanings()`; it does not duplicate it.
- No Persian translation was fabricated anywhere — the 1,324 unglossed-synonym records are reported, not auto-filled.
- `WordMeaningsBlock.vue` remains the single shared display component; no new competing display component was introduced this phase.
