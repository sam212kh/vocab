# Phase 23 — Progress dashboard

The Progress view already contained retention, vocabulary stages, transfer, communication evidence, skill gaps and honest empty states. Phase 23 adds an **Evidence by skill** section sourced from `buildSkillMeasurements()`.

Each row shows the current skill classification, the existing observed estimate when sufficient evidence exists, independent observations, and vocabulary assisted successes where available. A missing estimate is rendered as insufficient evidence rather than zero or a fabricated percentage.

The section is localized through exact `progress.*` keys in the existing locale service. It does not translate learner content or mutate stored progress.

