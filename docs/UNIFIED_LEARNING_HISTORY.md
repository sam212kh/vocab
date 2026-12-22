# Unified Learning History — Audit

## Status: partially unified already; real, specific gaps identified, none closed this session

## What already exists

Every attempt-history store in the app uses the same pattern — Pinia +
`createVersionedRepository` (versioned `localStorage`, append-only,
never-overwrite) — so there is no competing persistence mechanism to
reconcile. Confirmed stores:

- `src/stores/learningEvidence.ts` — the general evidence ledger (grammar,
  reading, listening, vocabulary, etc.)
- `src/stores/writingHistory.ts` — Writing Lab submissions + evaluations
- `src/stores/labAnswerHistory.ts` — Engineering Lab module/daily free-text
  task submissions + evaluations
- `src/stores/coachHistory.ts` — AI Coach (`CoachView.vue`) conversations
- `src/stores/interviewHistory.ts` — Career English mock-interview answers
  (`CareerView.vue` — a *different* interview system from Engineering Lab's
  scenario-based interviews)
- `src/stores/memoryLabHistory.ts` — Hard Words memory-lab sessions
- `src/stores/conversations.ts` — scenario-based AI Tutor conversations
  (`ConversationView.vue`)

`src/views/LearningHistoryView.vue` (route `/progress/history`) already
**unifies three of these**: it imports and reads from
`useLearningEvidenceStore`, `useWritingHistoryStore`, and
`useLabAnswerHistoryStore` together into one cross-feature history/search
view. This was true before this session and was not built by it — found by
reading the view's imports directly, not assumed from its name.

## Confirmed gaps (not closed this session)

`LearningHistoryView.vue` does **not** pull in:

- `coachHistory` (AI Coach conversations)
- `interviewHistory` (Career English mock interviews)
- `memoryLabHistory` (Hard Words memory-lab sessions)
- Engineering Lab's **scenario/interview** transcripts (the turn-based
  conversations played through `LabScenario`, including the 8 interview
  scenarios in `INTERVIEW_SIMULATOR.md`) — these are structurally different
  from the free-text `labAnswerHistory` records this view already reads, and
  were not found persisted to any append-only store at all during this
  session's audit; Engineering Lab's own docstring states "mastery is
  derived from the Learning Evidence ledger," which covers scoring but not
  a replayable transcript of what was actually said turn by turn.

## Recommended next scoped unit (not started)

Extend `LearningHistoryView.vue` to additionally read `coachHistory`,
`interviewHistory`, and `memoryLabHistory` (three `useXStore()` calls plus
mapping each into the view's existing `HistoryEntry` shape — the view
already defines that union, so no new history store is needed for these
three). Whether scenario/interview transcripts need their own new permanent
store, versus being acceptable as evidence-only, is a product decision for
the user: scenario-engine `completionCriteria` already requires each step be
satisfied, but there is currently no way for a learner to re-read what they
said in a finished interview, unlike every other graded attempt in the app.

## Verification

Audit only — no code written for this phase, so nothing new to test. The
existing 3-store unification in `LearningHistoryView.vue` is exercised by
the full `vitest` run reported in `ALL_LABS_COMPLETION_REPORT.md` (unchanged
by this session, confirmed still passing).
