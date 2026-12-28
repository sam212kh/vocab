# Vocabulary Content Quality Report

## Scope of this pass

This was a **code-path audit** (which routes render which fields, and whether any of them truncate a word's verified meanings), not a line-by-line content audit of every vocabulary JSON record in `public/data/`. The codebase has no existing tooling to enumerate "every word with N meanings" in bulk, and building one was out of scope for a defect-fix pass — see Remaining Limitations below.

## What was actually verified

- `getMeanings()` (`src/services/vocabularyMeanings.ts`) — correct by inspection and by its existing test suite (`vocabularyMeanings.test.ts`): splits multi-sense `meaning` strings, merges `synonyms`, de-duplicates with Persian-normalized keys, preserves order, never invents.
- Every vocabulary-rendering route/component in `src/` (components, views, composables, stores) was grepped for meaning-truncation patterns and read in context — see `docs/VOCABULARY_GLOBAL_ROUTE_AUDIT.md` for the full table.
- Sample words checked against real content during live verification this session: `achieve` (3 senses: "به دست آوردن - موفق شدن - انجام دادن"), `commute`/`accelerate`/etc. in `public/data/reading/remote-work.json` (confirmed English-gloss + single-Persian-translation shape, not a truncation case).

## What was NOT exhaustively counted

The brief asked for "actual number of vocabulary records audited / number with complete meanings / number with missing meanings or examples" as a bulk content statistic. That requires iterating every lesson JSON file under `public/data/` and running `getMeanings()` + example-presence checks against each record — a legitimate follow-up tool, not built this pass because:

1. It's a reporting utility, not a defect fix — the actual code-level bugs (Daily Journey, Hard Words fallback) are fixed and verified; a bulk audit script wouldn't have found anything the route-level audit didn't already find, since the truncation was in rendering code, not content.
2. Fabricating a plausible-sounding count without having actually run such a script would violate the task's own rule against reporting assumed results as actual ones.

**Recommended follow-up** (not done here): a small script using `loadManifest()` + `loadLesson()` + `getMeanings()` across every lesson file, reporting per-word meaning count, example count, and any word where `meaning` contains `؛`/`;` but `synonyms` is empty (a signal worth spot-checking, not necessarily a defect).

## Genuine content-shape findings

- `ReadingVocabularyItem` (`src/types/reading.ts`) deliberately has no `synonyms` field — reading-passage vocabulary is authored as single English-gloss + single-Persian-translation pairs, a different (and simpler) content model than lesson `Word` records. Not a defect; a different, intentionally lighter format for passage glossaries.
- `Example[]` on `Word` is flat, not keyed per-meaning (see source-of-truth doc) — a real authoring-format limitation that affects what "associate each example with its meaning" can mean in practice. Every route shows all available examples honestly rather than fabricating a per-meaning mapping.

## Duplicate meaning handling

`getMeanings()`'s de-duplication (`meaningKey()`) was exercised by its existing test suite before this session and re-confirmed by reading it: it normalizes ی/ي, ک/ك, diacritics, and ZWNJ/whitespace before comparing, so "روشنی" and "روشنى" (different ی-character) collapse to one entry, while "روشنی" and "دقت" (genuinely different senses) never do.
