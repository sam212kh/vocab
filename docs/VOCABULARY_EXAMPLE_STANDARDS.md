# Vocabulary Example Standards (Phase 21)

## The target pattern

```
English word:      mitigate
Persian meanings:  کاهش دادن اثر یا ریسک · کم کردن شدت · تخفیف دادن
Example (English): This policy helps mitigate the risks.
Example (Persian): این سیاست به کاهش ریسک‌ها کمک می‌کند.
```

`WordMeaningsBlock.vue` already renders exactly this shape wherever it's used: headword + POS + every `getMeanings()` entry joined, then every example's English and Persian side by side in a collapsible section.

## What's already enforced (and verified clean this phase)

`src/services/contentValidation.ts` already fails the build (`npm run validate:content`) if:
- a word has zero examples (`example-missing`, warning),
- an example's English sentence is empty (`example-sentence-empty`, error),
- an example has no Persian translation, or the Persian field isn't actually Persian (`example-persian-missing`, error),
- an example's Persian "translation" still contains the untranslated English headword (`example-headword-untranslated`, error),
- the same example sentence is repeated more than once within one word's own example list (`example-duplicate-within-word`, warning).

The Phase 21 bulk audit (`docs/VOCABULARY_DATA_QUALITY_AUDIT.md`) independently confirms the current dataset is clean on all of these: 0 missing examples, 0 missing Persian translations across 6,858 records.

## The real limitation: examples are not keyed per-meaning

`Example[]` on `Word` (`src/types/vocabulary.ts`) is a flat array — there is no authored field linking "example #2" to "meaning #2." For a word with 3 meanings and 2 examples, the content genuinely does not say which example illustrates which sense.

**What this means in practice**: every PASS route (via `WordMeaningsBlock`) shows all meanings together, then all examples together, rather than inventing a false one-to-one mapping. This is the honest choice given the actual content format — fabricating an association the source data doesn't have would violate "do not show unrelated examples as if they explain the current sense" by creating a FALSE explicit claim, worse than the current honest "here are the meanings, here are the examples" presentation.

**If per-meaning example association is wanted**, it requires a content-authoring change (adding a `meaningIndex` or similar field to each `Example`), not a code change — flagging as a real, scoped future content-model extension, not implementing a guess at it.

## Multiple examples per word

Already supported structurally — `examples: Example[]`, and `WordMeaningsBlock` iterates all of them. The bulk audit's by-level/by-course breakdowns (`VOCABULARY_QUALITY_REPORT.md`) show real per-word example counts; most records in this dataset carry 1-3 examples.

## No example is fabricated, ever

Confirmed by code read (not assumption): no function in `src/services/vocabularyMeanings.ts`, `src/components/learn/WordMeaningsBlock.vue`, or any of the routes audited this phase and the prior one generates, templates, or AI-completes an example sentence for display. Every example rendered to a learner is a verbatim authored string from `public/data`.
