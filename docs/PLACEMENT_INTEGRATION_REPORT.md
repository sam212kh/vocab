# Placement Integration Report

## What was already true before this sprint

The adaptive placement engine itself (`ai-service/assessment/`,
`src/services/assessmentClient.ts`, `assessmentEngine.ts`,
`PlacementView.vue`) was already real and already correct in isolation:

- It adapts item difficulty as the learner answers (`startAssessment`,
  `submitAnswer`).
- On finishing a skill, `PlacementView.vue:252-253` calls
  `skillProfileStore.recordVerified(currentSkill, result.result.level,
  result.result.confidence, ...)` — a genuinely verified estimate, not
  invented.
- It correctly limits itself to what it can actually test:
  `PLACEMENT_SKILLS = ['vocabulary', 'grammar']`, with
  `NOT_YET_ASSESSED_SKILLS = ['listening', 'reading', 'writing',
  'speaking']` surfaced honestly in the UI rather than guessed.

**The integration gap was entirely downstream.** Nothing read
`skillProfile.skills.vocabulary.current` to decide what the learner
should see next. This sprint's only placement-related change is closing
that gap — the assessment engine itself was not touched.

## What changed

`src/services/lessonSelection.ts` (`selectInitialLesson()`) now reads
`skillProfile.skills.vocabulary.current` and, when its `source ===
'verified'`, treats it as the highest-priority signal for the initial
course recommendation — ahead of the self-reported level, which is
always disclosed as a weaker, unverified signal. See
`docs/ADAPTIVE_LESSON_SELECTION.md` for the exact decision order.

Nothing about the assessment engine, its items, its scoring, or its UI
changed.

## Onboarding "Skip and start learning"

The brief flagged `OnboardingView.vue`'s "Skip and start learning" button
as a problem: it bypassed personalization entirely by routing to `/`
(Dashboard), which — before this sprint — always resolved to the
hardcoded Unit 1 lesson regardless of anything the learner had just told
onboarding.

**This needed no change to `OnboardingView.vue` itself.** The skip
button's behavior was never the bug — it correctly saves whatever the
learner chose in the `level` step
(`profileStore.update({ selfReportedLevel: selectedLevel.value })`,
`OnboardingView.vue:48`) before leaving. The bug was entirely that the
Dashboard ignored that value afterward. Now that
`DashboardView.vue`'s "Continue Learning" CTA calls
`selectInitialLesson()`, skipping placement correctly falls through to:

- A chosen level (e.g. "Some basic English" → A2) → routed to the
  matching course, disclosed as an estimate.
- "I'm not sure" (`selectedLevel = null`) → routed to the course picker
  with an explicit "choose your starting point" prompt — not a silent
  guess.

Same reasoning applies to `PlacementView.vue`'s own "Skip for now" button
on the test's intro screen, which also just routes to `/`.

## Guarantees preserved (per the brief's explicit rules)

- **No CEFR certification claims** — `confidenceLabel()` in
  `PlacementView.vue` already hedges ("a rough estimate", "a very rough
  estimate"); `lessonSelection.ts`'s `reason` string for the self-reported
  path explicitly says "not verified."
- **Technical vocabulary ≠ professional communication mastery** — the
  placement test only ever writes to the general (non-contextual)
  `current` estimate, never to `contexts.professional`, because its
  content isn't context-tagged. See `docs/SKILL_PROFILE_CONTEXT_MODEL.md`.
- **One skill's strong result doesn't inflate another** —
  `skillProfile.ts`'s `recordEstimate()` only ever updates the single
  named skill's state; this was already true and remains true.
- **Uncertain stays uncertain** — a learner with neither a verified nor a
  self-reported level gets `confidence: 'unknown'` and an explicit choice,
  never a default level.

## Limitations

- Placement still produces one general estimate per skill, not a
  per-context one — there is no professional-context placement content
  yet. A learner who is demonstrably strong at professional vocabulary
  (e.g. via career-module evidence) gets no credit toward a "verified"
  placement-level course recommendation, because `lessonSelection.ts`
  only looks at the general `vocabulary.current` estimate.
- Placement results for `listening`/`reading`/`writing`/`speaking` still
  don't exist, so `selectInitialLesson()` necessarily only ever keys off
  `vocabulary`.
