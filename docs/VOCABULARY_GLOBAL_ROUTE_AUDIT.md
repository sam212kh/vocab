# Vocabulary Global Route Audit

Evidence-based sweep of every route/component that displays vocabulary meanings, done by grepping the whole `src/` tree for `getMeanings`, `primaryMeaning`, `.meaning[0]`, `.synonyms[0]`, and raw `{{ word.meaning }}`/`{{ item.meaning }}` template interpolations, then reading each hit in context. See `docs/VOCABULARY_MEANING_SOURCE_OF_TRUTH.md` for the shared contract these are checked against.

## PASS — already complete, no change needed

| Route / component | Evidence |
|---|---|
| Listen & Repeat (`useListenRepeat.ts`, `ListenRepeatView.vue`) | Calls `getMeanings()`, joins the full list, speaks every meaning in order with pauses between. |
| Hard Words Memory Lab / Just Listen (`HardWordsMemoryLab.vue`) | `getMeanings()` at the meaning-recall step and in the Just Listen passive player. |
| Listen & Guess (`ListenGuessView.vue`) | `v-if="currentMeanings.length <= 1"` for the genuine single-meaning case, `v-else` renders the full `<ol>` — the reference pattern for "don't hide multiplicity, don't fake it either." |
| Practice (`PracticeView.vue`) | Wrong-answer feedback renders `WordMeaningsBlock` with the real `synonyms`/`examples`. |
| Review / Session / Meaning Recall / Speaking Practice / Global Vocabulary Lookup / Vocabulary Popover | All route through `WordMeaningsBlock`. |
| Reading — resolved vocabulary (`ReadingView.vue`, enriched branch) | `WordMeaningsBlock` with real `Word` data. |
| Hard Words — enriched branch (`HardWordsView.vue`) | `WordMeaningsBlock` when the saved word resolves to full lesson content. |

## FIXED this pass

| Route / component | Was | Now |
|---|---|---|
| Daily Journey retrieval reveal (`JourneyView.vue`) | Post-answer reveal showed only the typed answer + correct English word — **zero** Persian meaning content, even though `getMeanings()`-worthy data existed upstream. | Root cause: `journeyContent.ts` assigned raw `word.meaning` into `RetrievalItem.persian` and dropped `synonyms`/`examples` entirely. `RetrievalItem`/`IntroItem` (`types/journey.ts`) now carry optional `synonyms`/`example`; `journeyContent.ts` and `journeyPlanner.ts` forward them; the reveal renders `WordMeaningsBlock`, and the new-material-intro list shows the full joined meaning list + example (the template already had the slots, they were just never populated). |
| Hard Words — unenriched fallback (`HardWordsView.vue`) | Showed the saved `meaning` string raw when the word couldn't be matched to lesson content (no `synonyms` available in that case). | Now runs `getMeanings({ meaning, synonyms: [] })` so a `؛`/`;`-separated multi-sense string still splits correctly, instead of showing one undivided blob. |

## Checked and found to be FALSE POSITIVES (left alone)

| Route / component | Why it's not a bug |
|---|---|
| Reading — unresolved fallback, "Key Vocabulary" list (`ReadingView.vue`) | `.meaning` here is an **English** gloss field (see source-of-truth doc), `.persian` is the one real translation. No `synonyms` exists in `ReadingVocabularyItem` — there is nothing to lose. |
| Practice — post-session "Worth another look" recap row (`PracticeView.vue`) | Explicit `truncate` CSS class — a deliberate one-line scannable preview, not the teaching/feedback moment (which already correctly shows the full list, see PASS table above). |
| Conversation — "Useful expressions" (`ConversationView.vue`) | Transcript-extracted expressions, not `Word` objects; no synonyms data exists for these at all. |
| Grammar — `pattern.meaning` (`GrammarView.vue`) | Grammar-pattern description field, unrelated to vocabulary meanings. |

## Route coverage matrix

| Route | Meanings complete? | Examples shown? | RTL/LTR | Notes |
|---|---|---|---|---|
| `/learn` (Lesson/Learn stage) | PASS | PASS | PASS | Via `WordMeaningsBlock`-equivalent in `LearnStage.vue`. |
| `/practice` | PASS (fixed indirectly via active-recall work) | PASS | PASS | See `docs/ACTIVE_RECALL_CORRECTION.md`. |
| `/meaning-recall` | PASS | PASS | PASS | Already used `getMeanings()`/expected-count logic correctly. |
| `/listen-repeat` | PASS | PASS | PASS | Both lesson mode and the Hard Words Memory Lab. |
| `/hard-words` | PASS (enriched) / FIXED (unenriched fallback) | PASS | PASS | |
| `/journey` (Daily Journey) | FIXED | FIXED | PASS | See above. |
| `/reading` | PASS (resolved) / N/A (unresolved — different field semantics, not a gap) | PASS | PASS | |
| `/review`, `/session` | PASS | PASS | PASS | |
| Global word lookup / popover | PASS | PASS | PASS | |
| `/conversation`, `/grammar` | N/A | N/A | PASS | Not vocabulary-`Word`-backed; false positives, not in scope. |

No route in this matrix is marked PASS without having been read directly in source (not assumed from "it uses a shared component").
