# Guided Learning Flow

## Audit findings

The previous flow had a useful Learn screen and independent Practice, Cloze,
Quiz, and Meaning Recall routes, but there was no lesson-level sequence. The
old course list linked every lesson directly, and the Dashboard's main action
could open Daily Journey or a bookmark without identifying the next curriculum
step. Meaning Recall also updated SRS but did not write to the Learning Evidence
Engine.

## Implemented flow

The existing vocabulary manifest remains the curriculum source:

`Course → ordered lesson list → lesson words → guided steps`

Each vocabulary lesson now derives this sequence from its actual content:

1. Learn expressions, meanings, examples, and pronunciation.
2. Practice independent English recall.
3. Meaning Recall only when at least one word has more than one verified
   meaning from the existing meaning data.

The lesson page shows the current step, objective, completed-step count, and
one primary Continue action. Completion screens return to the lesson, where the
next step or next lesson is clear.

## Reused infrastructure

- vocabulary manifest and cached lesson loader;
- existing LearnStage and learning-position bookmark;
- existing WordProgress SRS store;
- existing Learning Evidence Engine and evidence ledger;
- existing Meaning Recall validator;
- existing router and Dashboard navigation.

No second progress database or new mastery model was introduced.

## Current limitations

The initial guided vertical slice is vocabulary-first. Grammar, reading,
listening, speaking, and real-life modules retain their existing independent
flows and should be mapped into later lesson manifests rather than guessed into
vocabulary lessons. Lesson files are loaded for course locking, so very large
courses may need a manifest-level summary cache in a future optimization.
