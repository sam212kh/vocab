# Phase 16 Adaptive Practice

## Existing prioritization reused

Vocabulary review continues through the existing WordProgress SRS and Daily
Journey planner. Due words, hard words, repeated mistakes, and current lesson
content remain the sources of practice selection; no parallel scheduler was
introduced.

The available activities remain distinct:

- Learn for introduction, audio, examples, and save-to-Hard-Words;
- Practice and Meaning Recall for retrieval;
- existing listening and speaking activities for pronunciation/production;
- Daily Journey and transfer activities for application in new contexts.

The guided vocabulary sequence only adds Meaning Recall when the word's own
verified data contains multiple meanings. It does not introduce unsourced
paraphrases or force every word through every activity.

## Hard Words

Hard Words remains the existing single store with duplicate prevention. New
saves may retain source context, module, course, and lesson IDs. Existing
records migrate without data loss. Full vocabulary enrichment still uses the
existing bounded lookup service, so a saved item from outside the vocabulary
library remains explicitly unmatched rather than being fabricated.
