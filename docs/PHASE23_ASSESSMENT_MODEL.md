# Phase 23 — Assessment model

## Audit

Assessment already has one server-authoritative adaptive path in `ai-service/assessment`: sanitized items, submitted answers, administered records, per-level evidence, bounded confidence, and an explicit non-certified estimate. The client mirrors history but never receives answer keys. Placement is therefore retained; this phase does not create a second assessment flow.

The main limitation is coverage: placement is skill-specific but not every skill has comparable independent production evidence. A result is an internal starting estimate, not a CEFR certificate.

## Changes

Progress now exposes a view model over the existing Learning Evidence Engine and Skill Gap report. It reports observed independent evidence by skill, keeps vocabulary assisted successes visible but separate, and leaves missing evidence as “needs more evidence”. No verdict is persisted and no new score is stored.

