# Phase 20 — Sentence Construction

No duplicate sentence-construction engine was introduced. Existing grammar exercises already support:

- fill-in-the-blank construction;
- sentence ordering;
- grammar correction;
- Persian-to-English translation;
- short answers;
- multiple-choice recognition.

`grammarCurriculum.ts` makes the intended progression visible, while the existing exercise engine validates each exercise and the evidence bridge distinguishes recognition from recall. Hint-assisted answers remain non-independent through the existing `hintUsed` flag.

Remaining gap: the current grammar JSON does not provide a dedicated independent transfer prompt for every topic. Those prompts should be authored and reviewed topic by topic rather than generated mechanically.
