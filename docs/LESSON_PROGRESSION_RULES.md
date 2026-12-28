# Lesson Progression Rules

## Step completion

- Opening a lesson creates no completion credit.
- Learn is complete when every word has been exposed through the existing
  evidence ledger. Existing attempted word progress is accepted as a backward-
  compatible introduction signal.
- Practice is complete when every word has an attempted answer in the existing
  WordProgress record.
- Meaning Recall is eligible only for words where `meaningRecallTarget` finds
  more than one verified meaning. It is complete when every eligible word has
  a named `meaning-recall` evidence attempt.
- A step can be complete while the learner still needs review. Completion and
  mastery are intentionally different.

## Unlocking

- Lesson 1 is available.
- The first unfinished lesson and all previously completed lessons are
  reviewable.
- Future lessons remain locked until the previous lesson's required eligible
  steps are complete.
- A lesson with no loaded content is not marked complete.
- No CEFR or arbitrary score threshold was added; the existing evidence and
  SRS records remain authoritative.

## Persistence and migration

The existing learning-position bookmark continues to resume the last viewed
expression. WordProgress and the evidence ledger are unchanged in storage
format. Practice and Meaning Recall now add evidence entries with contexts
`practice` and `meaning-recall`, respectively.
