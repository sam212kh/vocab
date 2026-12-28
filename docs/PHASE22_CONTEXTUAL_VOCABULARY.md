# Phase 22 — Contextual Vocabulary

Key vocabulary is now selectable both in the passage text and in the vocabulary list. The selected word shows the sentence where it appeared, pronunciation/audio, Persian support and a Hard Words action.

The app first attempts to resolve the word through the authoritative vocabulary library and `WordMeaningsBlock`, which renders all verified meanings from `getMeanings()`. If the word is not in that library, the authored reading entry remains available with its passage Persian meaning and is saved with `module: reading` plus the original sentence context. Duplicate prevention stays in `useHardWordsStore`.

The passage itself and user content are never translated or replaced by the lookup.
