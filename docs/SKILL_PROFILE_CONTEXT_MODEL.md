# SkillProfile Context Model

## The problem

`SkillProfile` tracked one CEFR estimate per skill (`vocabulary`,
`grammar`, `listening`, `speaking`, `reading`, `writing`). There was no
way to represent "strong at everyday speaking, unknown at professional
speaking" — a single learner with strong technical vocabulary (e.g. from
the existing "English Upgrade"/"Hard" vocabulary batches, which are
tagged `business`/`technical`) had no mechanism to be read as anything
other than uniformly strong or uniformly weak at "vocabulary," full stop.
The mega-task brief is explicit that this must not happen: "Do not treat
technical vocabulary recognition as professional communication mastery,"
and "A learner may have strong technical reading skills but weak everyday
speaking. Do not average these abilities into one misleading level."

## The model

`SkillState` gained a `contexts` field, independent of the pre-existing
`current`:

```ts
export type LearningContext = 'everyday' | 'professional'

export interface SkillState {
    skill: SkillName
    current: ProficiencyEstimate | null        // unchanged — the general estimate
    contexts: Record<LearningContext, ProficiencyEstimate | null>  // new
    history: AssessmentResult[]
    strengths: string[]
    weaknesses: string[]
}
```

- `current` keeps its exact pre-existing meaning and behavior — every
  existing call site that doesn't pass a context continues to read/write
  it exactly as before. No existing test needed to change.
- `contexts.everyday` and `contexts.professional` are independent,
  separately-nullable estimates. Recording one never touches the other,
  and never touches `current`.
- A profile migrated from before this field existed gets
  `{everyday: null, professional: null}` — explicit "not yet assessed,"
  not inherited from `current` and not zero. This mirrors the existing
  rule for `current` itself ("null means genuinely not yet assessed in
  any way — never invented") — it would have been inconsistent to apply
  that discipline to one axis and then default-assume the other.

`useSkillProfileStore().recordVerified/recordObserved/selfReportLevel`
all take an optional trailing `context` argument. Omit it → old behavior
exactly. Pass `'professional'` → only `contexts.professional` changes.

## How content gets classified into a context

**Never from the learner's goal.** The brief is explicit about this:
"Do not classify generic content as Professional English merely because
the learner's overall goal is professional." Context is assigned by what
the *content* is about, via `src/services/learningContext.ts`:

```ts
contextFromDomainTags(domainTags) // uses the EXISTING DomainTag field
// 'general' | 'travel'              → 'everyday'
// 'business' | 'technical' | 'academic' → 'professional'
// mixed or absent                   → null (unknown, not guessed)
```

This reuses `DomainTag`, a field that already existed on course/lesson
manifests (`ContentMetadata.domainTags`) before this sprint — no new
content-tagging scheme was invented.

### Where this is actually wired up this sprint

Two evidence sources were unambiguous enough to tag directly, without
waiting for `contextFromDomainTags` to be threaded through every content
loader:

- **`careerEvidence.ts`** (interview-prep answers) → always
  `context: 'professional'`. The entire career module's manifest is
  domain-tagged `business`/`technical`; there's no ambiguity.
- **`conversationEvidence.ts`** (free conversation + scenario-based
  practice) → always `context: 'everyday'`. Every scenario source it
  currently draws from (`real-life`, `immersive`) is domain-tagged
  `general`/`travel`. This is a documented constant, not a computed
  classification — the comment at the call site says explicitly that it
  must become conditional the day a professional-context conversation
  scenario exists.

`contextFromDomainTags()` itself is exported and tested
(`learningContext.test.ts`) but not yet called from a wiring point beyond
those two — see Limitations.

## `PerformanceEvent` gained the same axis

```ts
export interface PerformanceEvent {
    // ...unchanged fields...
    context: LearningContext | null
}
```

`usePerformanceStore().summarizeAllByContext('professional')` sits
alongside the existing `summarizeAll()`, filtering by `event.context`.
Pre-existing stored events (no `context` field at all) migrate to
`context: null` — not `'everyday'` — for the same "absence isn't zero"
reason as above.

## Limitations (honest, not fixed this sprint)

- Most existing evidence sources (SRS word reviews, the evidence ledger
  used by `guidedLearning.ts`, grammar/reading/writing/listening
  exercises) do **not** yet tag a context on each attempt. They remain
  `context: null` / untracked. The vocabulary course manifests
  (`manifest.json`) mix `general`+`business`+`technical` tags at **course**
  granularity (e.g. "English Upgrade" is tagged all three at once), which
  is too coarse to split per-word — `contextFromDomainTags()` correctly
  returns `null` (unknown) for that case rather than guessing, but that
  also means those courses currently contribute to neither track's
  contextual estimate.
- `learningRecommendation.ts` does not yet consume
  `summarizeAllByContext()` — a learner's professional-speaking weakness
  (if it were tracked) would not yet produce a differentiated Dashboard
  recommendation. The data plumbing exists; the consumer doesn't yet.
- The placement test produces only a general (non-contextual) verified
  estimate — see `docs/PLACEMENT_INTEGRATION_REPORT.md`.

These are the natural next-sprint wiring points, not design gaps — the
model was built to make them additive, not to require touching
`SkillProfile`'s shape again.
