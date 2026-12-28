# Global Word Lookup QA Report

## Completed

- Existing lookup, vocabulary, meanings, Hard Words, route, and rendered-content audit completed.
- `npm test`: 81 files, 896 tests passed.
- `npm run build`: passed (`vue-tsc -b` and Vite production build).
- Added duplicate-context coverage to `src/stores/hardWords.test.ts`.
- Verified the shared `getMeanings()` path remains the source for all Persian meanings.

## Covered behavior

- Punctuation trimming and phrase whitespace normalization in the global selection path.
- Desktop selection and mobile `touchend`/long-press completion path.
- Input, textarea, select, contenteditable, link, button, summary, and answer-control exclusion.
- Context sentence capture and preservation in Hard Words.
- Complete Persian meaning persistence through the shared meanings block.
- Duplicate prevention and context merging.
- Authored collocation/related-expression resolution.
- Dynamic/AI text fallback when the local vocabulary data has no match.
- RTL/LTR inherited from the application root with English selection content explicitly `dir="ltr"`.

## Remaining release checks

- Browser E2E scenarios A–E should be run against seeded content with Playwright and a mobile emulation profile.
- Real iOS Safari and Android Chrome long-press behavior should be checked manually.
- Accessibility should be smoke-tested with a screen reader for dialog announcement and focus restoration.
- Lint is not configured in `package.json`; no lint command was available to run.
