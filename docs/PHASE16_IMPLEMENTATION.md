# Phase 16 Implementation

## Delivered

- Added optional authored vocabulary fields for collocations, related
  expressions, and usage notes. They render only when present in source data.
- Kept `WordMeaningsBlock`/`getMeanings()` authoritative and made Persian
  duplicate comparison keyboard-normalization aware.
- Added the derived `VocabularyMasteryStage` mapper on top of evidence and SRS.
- Added source metadata to new Hard Words saves while preserving legacy records
  and duplicate behavior; Hard Words now supports local search and shows saved
  context when available.
- Added vocabulary-learning presentation support for collocations and related
  expressions in the existing Learn experience.
- Preserved Meaning Recall validation, independent evidence rules, and SRS
  scheduling.

## Tests

Added/updated tests cover duplicate meaning normalization, mastery-stage mapping,
Hard Words source metadata, and uncapped multi-meaning behavior. Final
validation: 74 test files and 864 tests passed; `npm run build` passed with only
the existing Vite dynamic/static import warnings.

## Content gaps and limitations

The current vocabulary corpus has no authored collocation/related-expression/
usage fields, so the UI cannot honestly display those for existing words yet.
Five unique headwords lack matching Persian audio. Sentence production for
vocabulary remains connected to the existing Journey/AI sentence-evaluation
infrastructure rather than a new per-word evaluator. A future content pass can
add verified fields and audio without changing the runtime model.
