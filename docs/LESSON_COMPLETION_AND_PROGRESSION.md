# Lesson Completion and Progression

## Complaint investigated

"A learner completes a lesson and passes its assessment but does not move to the next lesson."

## Files involved (real paths, verified by reading)

- `src/services/guidedLearning.ts` — the single source of truth for "is this lesson complete."
- `src/stores/learningPosition.ts` — **not** a progression engine; a "last viewed index" bookmark for Dashboard's resume link only, explicitly scoped to never feed progress/scoring.
- `src/views/LessonView.vue` — computes the in-lesson CTA and (now) the next-lesson lookup.
- `src/views/CourseView.vue` — the lesson list / unlock checkmarks.

## What's actually correct (verified, not assumed)

- `CourseView.vue` and `LessonView.vue` both call the same `guidedStepStatuses()`/`lessonComplete()` — one engine, consistently applied. No duplicate progression system.
- No hardcoded `'Unit 1'`/`unit-1`/`batch-01` fallback found anywhere in `src/stores` or `src/services` (grepped as literals).
- `GUIDED_STEPS` (`guidedLearning.ts`) is `learn → practice → meaning-recall`, each gated on real evidence (exposure, attempted-correctly, and `hasContext(..., 'meaning-recall')` respectively) — not on lesson-completion-percentage guesswork.
- `meaning-recall` is only `required` when `eligibleForMeaningRecall(words)` finds at least one word with `getMeanings().length > 1` — a lesson where every word genuinely has one sense correctly skips this step entirely (`guidedStepStatuses` marks it `eligible: false`, and `completed` falls back to `true`).
- `LessonView.vue`'s guided-sequence section already renders a visible checklist (`guidedStatuses`, "X / Y steps") with checkmarks per step, plus "This lesson is complete" messaging — so the UI does make the three required steps explicit, Quiz/Cloze/Matching are shown underneath as de-emphasized "Or try" extras, not blended into the primary CTA.

## The one real gap found: zero test coverage for advancing between lessons

`nextLesson` was previously computed inline in `LessonView.vue` as `courseLessons.findIndex(...) + 1`, with no unit test anywhere exercising "last lesson in a course → no next lesson" or "lesson id not found → don't guess a fallback."

**Fix**: extracted as `findNextLesson<T extends { id: string }>(courseLessons, currentLessonId)` in `guidedLearning.ts`, used by `LessonView.vue` unchanged in behavior, now covered by 5 new tests in `guidedLearning.test.ts`:
- middle lesson → next lesson in order
- last lesson in course → `null` (not a guessed fallback)
- single-lesson course → `null`
- a lesson id absent from the course array (stale route) → `null`, never a guess
- empty course → `null`

## Why "did the assessment but didn't advance" is most likely NOT a bug

Quiz (`/quiz?courseId=...&lessonId=...`) is listed in `LessonView.vue`'s secondary "Or try" actions alongside Cloze and Matching — it is deliberately **not** one of the three required guided steps. This is a pedagogical design choice already present in the code (the three required steps test the same vocabulary via three different skills: recognition exposure, typed English recall, and full-meaning recall), not an oversight. A learner who does Learn + Quiz but never visits the primary "Continue to Meaning Recall" CTA will correctly not see the lesson marked complete — the UI already tells them what's next, prominently, as the primary button.

No functional defect was found in the unlock/navigate mechanism itself after two independent reading passes (one via a dedicated research pass, one direct). If a stuck CTA is still observed, the most useful next step is a concrete repro (exact course/lesson, exactly what was done) rather than further speculative changes to working, now better-tested code.
