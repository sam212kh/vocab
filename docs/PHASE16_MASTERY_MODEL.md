# Phase 16 Mastery Model

Mastery is derived from the existing Learning Evidence Engine and SRS; no
second verdict store was added.

| Stage | Evidence basis |
|---|---|
| New | No qualifying lexical evidence |
| Introduced | Exposed in Learn or equivalent evidence |
| Recognized | Existing evidence-engine recognition stage |
| Recalled Independently | Qualifying unaided, verified recall on the engine's required days |
| Used in a Sentence | Qualifying verified production evidence in distinct prompts |
| Applied in a New Context | Qualifying verified application evidence in distinct contexts |
| Due for Review | Existing SRS schedule says due; overlay can coexist with any underlying stage |
| Consistently Retained | Existing delayed-retention rule, including the required time gap |

`vocabularyMasteryStage()` maps an `ItemSummary` plus an SRS due flag to these
stable stage IDs. Assisted, copied, hinted, or unverified answers never become
independent mastery. SRS `mastered` status alone never promotes an evidence
stage.

Meaning Recall continues to derive its accepted meanings from
`meaningRecallTarget()` and `getMeanings()`, so the system never pads a word to
an invented number of meanings.
