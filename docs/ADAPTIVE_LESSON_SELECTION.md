# Adaptive Lesson Selection

## The bug this fixes

`DashboardView.vue`'s "Continue Learning" card computed its target lesson
like this (before this sprint):

```js
const continueLearningRoute = computed(() => {
    const lesson = lastLesson.value
    return lesson
        ? `/courses/${lesson.courseId}/lessons/${lesson.lessonId}?w=${lesson.index + 1}`
        : '/courses/oxford-elementary/lessons/oxford-elementary-01'
})
```

`lastLesson` is `learningPositionStore.last` — a pure bookmark, `null`
until the learner has opened a lesson at least once. So **every single
new learner**, regardless of placement results, self-reported level, or
any evidence already on file, landed on the exact same hardcoded lesson:
Oxford Elementary Unit 1, "Classroom vocabulary." The placement test
(`PlacementView.vue`) already computed and stored a verified CEFR
estimate via `skillProfileStore.recordVerified(...)` — it was simply
never read by this computed property, or by anything else in the
selection path.

## The fix

`src/services/lessonSelection.ts` exports `selectInitialLesson()`, a
pure, synchronous, fully unit-tested function (`lessonSelection.test.ts`)
consulted by `DashboardView.vue` in place of the hardcoded string.

### Decision order

1. **Bookmark exists** → resume exactly where the learner left off
   (unchanged behavior — this was already correct).
2. **Verified vocabulary estimate exists** (`skillProfile.skills.vocabulary.current.source === 'verified'`,
   i.e. the learner took the placement test) → route to the course
   matching that CEFR band. Disclosed in the UI as verified.
3. **Self-reported level exists** (`learnerProfile.selfReportedLevel`,
   which is non-null by default — see `createDefaultLearnerProfile`) →
   route to the same band, but disclosed as an *estimate, not verified*,
   with a prompt to take the placement test.
4. **Neither exists** (the learner explicitly chose "I'm not sure" during
   onboarding, and never completed placement) → route to `/lessons`
   (the existing course picker) with an explicit "choose your starting
   point" framing. This is the one case where the old code silently
   guessed and the new code does not.

Each step only fires if every step above it has nothing to offer — a
verified estimate always wins over a self-reported one, which always wins
over "no idea."

### Why it returns a course, not a specific lesson

The function deliberately stops at the course level
(`/courses/oxford-intermediate`, not a specific lesson inside it).
`CourseView.vue` already has its own unlock logic
(`firstIncompleteIndex`/`isUnlocked`, backed by `guidedStepStatuses()`)
that decides which lesson within a course is next, and this sprint made
that logic evidence-aware too (see below). Duplicating "find the first
not-yet-mastered lesson" inside `lessonSelection.ts` would have meant two
places deciding the same thing from two different mastery signals —
instead, selection decides the *course*, and the existing (now-fixed)
per-course logic decides the *lesson*.

### The curriculum-equivalence table

```ts
const LEVEL_BAND_COURSE = [
    { levels: ['A1', 'A2'], courseId: 'oxford-elementary' },
    { levels: ['B1', 'B2'], courseId: 'oxford-intermediate' },
    { levels: ['C1', 'C2'], courseId: 'oxford-upper-advanced' },
]
```

The Oxford Word Skills series is the only vocabulary content in the app
that is leveled by name (Elementary / Intermediate / Upper-Intermediate &
Advanced). `public/data/manifest.json` carries no machine-readable CEFR
field for these courses (`course.level` is unset everywhere). Rather than
invent and store a new "assessment result," this sprint encodes the
existing, already-true naming convention as a documented table in code.
This is a curriculum-equivalence judgment call, not a generated
assessment — it says "this named course is the Intermediate one," not
"this learner is B1."

### Output shape

`InitialLessonDecision` carries `kind`, `route`, `reason` (shown to the
learner), `confidence` ('verified' | 'estimated' | 'unknown'), `track`,
`skillFocus`, `evidence` (which signals were actually consulted), and
`freshness`. `track` and `skillFocus` are currently always `'everyday'`
/`'vocabulary'`, because the only content this function can route into
today (the Oxford series) is everyday vocabulary — there is no leveled
professional-track course to route into yet (the career module is five
flat interview topics, not a starting curriculum). The fields exist now
so a future sprint that adds one doesn't need to change the decision
shape, only add a branch.

## Mastery-aware progression (`guidedLearning.ts`)

Separately, `CourseView.vue` unlocks a course's next lesson only once the
current one is "complete," which requires its Learn and Practice steps to
be done. Before this sprint, "done" meant `attempted()` — the learner had
made at least one attempt (right or wrong) *within that specific
course/lesson's own progress record*. A learner who already knew a word
from the SRS, a different course, or a Daily Journey had no way to skip
re-doing it here.

`guidedStepStatuses()` now also accepts a word as introduced/practised if
`masteredElsewhere()` is true: the evidence ledger
(`learningEvidenceStore`) shows that word at ladder stage `'recognized'`
or higher from *any* source. `'recognized'` requires an evidence weight
of 3 (`EVIDENCE_RULES.recognizedWeight`) — several independent correct
answers, not one lucky multiple-choice guess — so this cannot be
satisfied by a single correct answer, satisfying the "don't let one
correct MC answer unlock advanced content" requirement. The change is
additive (`attempted(...) || masteredElsewhere(...)`), so it can only make
more things completable, never fewer — no existing learner's progress can
regress.

## What this does NOT do yet

- It does not pick a *specific lesson* with a worked reason per word —
  only a course.
- It does not use the `professional` track at all in course selection, for
  the structural reason above.
- It does not change the placement test itself, or add professional-
  context assessment items.
- It does not touch `learningRecommendation.ts`'s secondary "recommended
  activities" list on the Dashboard — that still ignores context.
