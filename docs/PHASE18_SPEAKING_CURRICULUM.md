# Phase 18 Speaking Curriculum

## Audit

The existing app already has three speaking paths:

- `GuidedSpeakingView`: authored topics loaded from `public/data/speaking/manifest.json`.
- `SpeakingPracticeView`: vocabulary pronunciation practice using the existing speech recognizer and word progress store.
- `ConversationView`: open conversation, roleplay scenarios, follow-up turns, feedback modes, summaries and persisted sessions.

The manifest currently provides authored topics across A1 through B2, including introductions, family/home, daily work and interview practice. Topic level strings are preserved; the runtime orders the existing topics by the lowest authored CEFR band and difficulty. It does not claim missing coverage.

## Implemented sequence

Guided Speaking now follows:

1. Read/listen to the prompt and useful expressions.
2. Prepare a response in an editable text area, or record voice.
3. Review/edit the speech transcript.
4. Save the response.
5. For repeat steps, see transcript-match feedback.
6. For open steps, continue without an invented correctness grade and use Conversation Tutor for contextual feedback.
7. Retry or continue to the next step.

The existing TTS `SpeechButton`, Speech Recognition composable and Performance store are reused.

