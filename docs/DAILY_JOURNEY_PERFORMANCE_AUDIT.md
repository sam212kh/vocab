# Daily Journey Performance Audit

## Root cause

`JourneyView` previously awaited the full `loadContentSnapshot()` during route mount and again before starting. That snapshot loaded due vocabulary, several new-word lessons, every grammar topic, every real-life scenario, every listening activity, career sections, transfer patterns, and cross-skill manifests. Most of that data is not required to render the first valid vocabulary activity.

The route also used one `loading` flag for both essential readiness and the whole preparation lifecycle, which made the start action appear blocked by optional content.

## Expensive stages

| Stage | Previous behavior | Current behavior |
|---|---|---|
| Learner and SRS stores | Pinia repositories load synchronously on store creation | unchanged, required local state |
| Vocabulary manifest | required before planning | required before first activity |
| Due/new vocabulary lessons | due lessons and candidate lessons loaded sequentially | essential due/candidate lessons load concurrently |
| Grammar topics | all topic JSON loaded before route preparation ends | background only |
| Real-life scenarios | every scenario JSON loaded before preparation ends | background only |
| Listening activities | every activity JSON loaded before preparation ends | background only |
| Career sections | sequential section loads | concurrent background loads |
| Transfer/cross-skill manifests | blocking | background only |
| Planner | deterministic local calculation | runs once for the first activity, then again to extend pending work |

No AI Gateway or TTS request is part of journey initialization.

## Measurement note

The repository did not contain a pre-change timing harness or committed baseline trace. The new browser smoke harness records route readiness, first-activity readiness, background completion, request count, and failed requests; the QA report records the observed run and calls out the missing historical baseline rather than inventing one.
