# Phase 20 — Grammar Lesson Design

The Grammar page now separates teaching from testing:

- Learn phase: explanation, Persian meaning support, objectives, examples and audio.
- Practice phase: the shared `ExerciseSession` and `ExercisePlayer`.
- Review phase: existing `grammarProgress` scheduling and evidence recording.

The page labels the communication goal from the manifest's authored learning objectives. It does not translate or rewrite English learning examples. Persian UI strings use explicit locale keys and preserve English examples in LTR blocks.

Exercise types are classified for curriculum display only: recognition and ordering are guided practice; typed correction/translation/short answers are independent production; other supported types are treated as transfer-capable. Validation remains entirely in `exerciseEngine.ts`.

Open-ended answers continue to use the existing accepted/acceptable answer model. No single sentence is declared the only possible natural answer outside the content's configured answer set.
