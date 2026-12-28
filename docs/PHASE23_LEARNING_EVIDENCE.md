# Phase 23 — Learning evidence

The existing ledger remains authoritative for item-level evidence. Its ladder is:

`exposed → recognized → recalled → produced → applied → retained`

Only independent, verified successes advance a stage. Hints, copied corrections, AI-written answers, and shallow checks remain recorded as assisted or unverified evidence and do not establish mastery. `JourneyEvidenceRecord` preserves modality, hints, assistance, evaluator and transfer context.

The dashboard now uses `buildSkillMeasurements()` as a read-only adapter over that ledger and the existing skill-gap report. Performance events remain skill analytics; they are not copied into a second ledger.

