# Phase 11.4 — Curriculum & Learning Path Map

Date: 2026-11-25

## 0. The brief's proposed curriculum vs. what the content actually supports

The brief's Phase 11.4 example curriculum is a **CEFR Level → Units →
Lessons → Activities** tree (A1 Unit 1 "First Steps": Greetings,
Introducing Yourself, ...). The brief itself flags this as "an initial
curriculum proposal, not a claim that all content already exists" and says
"inspect actual content before defining the final curriculum." Having done
that inspection (see `docs/PHASE11_UX_AUDIT.md` §architecture notes and the
raw numbers below), building that exact tree now would mean inventing
curriculum structure the content doesn't actually have:

- There is **no "Unit" grouping anywhere in the data model** —
  `CourseManifest.lessons` is a flat array; "unit" currently only appears as
  UI copy counting lesson length (`LessonsView.vue`), not a real structural
  node.
- **CEFR tags don't exist on the bulk of vocabulary content.** The four
  non-Oxford vocabulary courses (English Upgrade, Hard, Very Hard, 504 —
  72 lessons, 1,514 words) have **zero** CEFR metadata, only free-text
  course/level labels. Only the three Oxford courses carry a CEFR *range*
  per course (not per lesson or per word): Elementary A1-A2, Intermediate
  B1, Upper-Advanced B2-C1.
- Grammar/Listening/Reading/Real-Life/Career/Writing/Speaking/Immersive
  **do** carry real per-item CEFR tags (A1-B2, verified counts in §2), so a
  CEFR-organized path is honestly buildable for those areas.

So this document proposes the curriculum that the *actual* content
supports, and explicitly separates it from a second, already-built,
**thematic, evidence-gated roadmap** that already functions as a learning
path today and needs to be made visible, not rebuilt.

## 1. The learning path that already exists: `src/services/roadmap.ts`

7 thematic stages, each gated on **demonstrated evidence** (independent
recall/production counts + completed daily journeys), not elapsed time or
clicking through:

| # | Stage | Needs (content sources) | Status right now |
| --- | --- | --- | --- |
| 1 | Everyday Foundations | vocabulary | **Available** (content exists) |
| 2 | Daily Communication | vocabulary, real-life | **Available** |
| 3 | Natural Conversations | real-life, conversation | **Available** |
| 4 | Social English | real-life, conversation | **Available** |
| 5 | Professional Communication | career | **Available** |
| 6 | Career & Interviews | career, conversation | **Available** |
| 7 | Advanced Fluency | advanced-content | **Permanently `content-pending`** — verified by reading `journeyContent.ts`: no code path ever adds `'advanced-content'` to `availableSources`. No such content exists in this repo at all. |

This is a real, working, honest implementation of exactly what the brief
asks for in principle ("the learner should see a clear journey... Do not
create empty lessons just to make the path look complete" — stage 7
correctly reports itself as pending instead of being faked). **Building a
new curriculum data model would duplicate this.** Phase 11.4's actual job
is: (a) extract this from its current home (inline in `JourneyView.vue`,
lines ~703-741) into a proper, reusable, visually-designed
`LearningPathView.vue` with real lesson-node styling (per Phase 11.8), and
(b) decide what "Advanced Fluency" content would need to exist to unlock
stage 7 — not invent placeholder content for it now.

## 2. What CAN honestly be organized as a CEFR Level → Unit tree today

Only the content types that already carry real per-item CEFR tags:

| Area | A1 | A2 | B1 | B2 | C1 | C2 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Grammar topics | 3 | 4 | 4 | 2 | 0 | 0 |
| Listening activities | 2 | 3 | 2 | 2 | 0 | 0 |
| Reading passages | 1 | 1 | 2 | 1 | 0 | 0 |
| Real-Life scenarios | 8 | 11 | 9 | 6 | 0 | 0 |

**No C1 or C2 content exists anywhere in the repository.** A CEFR-organized
path built from this table honestly covers A1-B2 only, and is thin per level
(e.g. only 1 reading passage at A1). This is not a defect introduced by this
phase — it's the real current state, and the path UI must represent levels
with little content honestly (e.g. "2 activities so far" rather than
implying a full curriculum).

**Vocabulary does not fit this tree without new tagging work.** The
suggestion of using vocabulary lessons as curriculum units (e.g. "Unit 1:
First Steps - Greetings...") would require either (a) tagging the existing
1,514 non-Oxford words with real CEFR levels (a content-authoring project
on the scale of the Phase 10 Cloze-quality pass, not something to improvise
inside Phase 11), or (b) using the Oxford courses' existing coarse ranges as
a rough proxy. This phase uses (b) only, labeled as a rough range, not a
precise per-lesson level.

## 3. Proposed structure for this phase (not the brief's literal tree)

**Primary learning path shown to the learner: the 7-stage thematic roadmap
(§1)**, visualized as connected nodes, each stage showing its real
unlock requirement (e.g. "40 independent recalls · 8 sentences you built ·
6 completed journeys") pulled directly from `buildRoadmap()` — no new
progression logic.

**Secondary, explicit CEFR view** (for learners who want to see the
A1→B2 ladder, and for the placement-test result screen to point into):
derived directly from existing manifests' `cefrLevel` fields (§2) grouped
by band, with vocabulary shown via the Oxford courses' range labels only.
This is a *read-only view over existing manifests*, not a new content
model — no new JSON schema, no new "unit" entity.

**Starting point after placement/onboarding**: rather than a fabricated
"Unit 4," the recommended starting point is:
- The learner's current `currentRoadmapStage()` (always `'everyday-foundations'`
  for a brand-new learner, since no evidence exists yet — honest, not a
  shortcut).
- A real lesson/course pointer appropriate to the vocabulary/grammar
  estimate from the placement test (e.g. "English Upgrade, Batch 3" for a
  B1 vocabulary estimate), chosen from the actual manifest, not an invented
  unit number.

## 4. Unlocking rules

Reuse `buildRoadmap()`'s existing state machine as-is
(`locked|available|in-progress|completed|content-pending`) — already
satisfies the brief's rules:
- Starts from evidence (zero for a new learner, non-zero for an existing
  one via `journeyStore.evidence`/`completedJourneyCount` — already wired).
- Progression requires demonstrated evidence, not merely visiting a screen.
- Does not block access to any module — `roadmap.ts`'s own header comment:
  "the roadmap only describes progress," it never gates the sidebar/router.
- A weak-skill recommendation channel already exists
  (`journeyPlanner.ts`'s weak-dimension biasing) — no new recommendation
  engine needed.

## 5. Remaining limitations

- Stage 7 ("Advanced Fluency") has no content and will show
  `content-pending` indefinitely until advanced content is authored — this
  phase does not invent that content.
- The CEFR view (§3) is honest but thin at every level and has no B2+
  options for vocabulary/grammar beyond what the placement test itself can
  measure (§`PHASE11_PLACEMENT_ASSESSMENT.md`).
- No per-word CEFR tagging exists for 1,514 of the ~6,858 vocabulary words
  outside Oxford; recommending a vocabulary starting point for a placed
  learner uses the existing free-text level labels (e.g. "Upper-Intermediate")
  as a rough proxy, not a verified CEFR mapping.
