# Phase 20 Grammar Audit

## Existing implementation

Grammar already uses the shared manifest/content loader, `Exercise` union, `exerciseEngine`, `grammarProgress` store, SM-2 scheduler, evidence ledger bridge, performance events, locale service, and `GrammarView`. Existing lessons have bilingual explanations, examples, CEFR labels, objectives, hints, targeted common errors, and mixed recognition/typed practice.

## Findings

- The lesson screen taught explanation and examples, but pattern, situation, comparison, and transfer were not first-class data.
- Topic progress was topic-level and did not expose a ladder from recognition to independent production/application.
- Typed evidence existed, but sentence construction was not explicit and open-ended construction had no dedicated transfer contract.
- Writing, speaking, and conversation already have evaluators/evidence paths; Grammar had no reusable task descriptor to hand them a target pattern.
- The manifest covered A1–B2 unevenly: there were no dedicated topics for there is/are, present continuous, countability, or reported speech.
- Placement and progress systems are reused; no second placement or progress system was added.

Existing unrelated content validation still reports eight Oxford example-template errors and many historical warnings. Those are outside the Grammar change.
