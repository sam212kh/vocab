# Phase 21 — Integrated Curriculum

## Audit findings

English Upgrade already had the important integration seams: Daily Journey loads vocabulary, grammar, Real-Life, listening, career and transfer content; the planner sequences recognition, recall, production and fluency; and the evidence bridge writes to the shared ledger. Vocabulary, grammar, speaking and writing also have independent content manifests and progress stores.

The missing connection was a topic-level map telling the learner which authored resources belong together. `ContentSnapshot` now builds that map through `buildIntegratedUnits()` from the existing Real-Life, Grammar, Listening, Reading, Speaking and Writing manifests.

The map currently uses each Real-Life scenario as the topic anchor and selects at most one matching source per skill using deterministic title/category/objective signals. A missing match stays absent; content is never invented. The existing planner and progress stores remain authoritative.

## Current flow

When a Daily Journey chooses a Real-Life theme, its plan now carries the matching `integratedUnit`. The running Journey displays the practical objective and the connected skills. Existing activity selection still decides which activities fit the learner's time and evidence.
