# Phase 13 — Immersive English Learning

## Implemented vertical slice

Phase 13 starts with a reusable scenario engine and two representative scenarios:

- `restaurant-reservation-problem` (A2, everyday life)
- `hotel-booking-missing` (B1, travel)

Scenario definitions live in `public/data/immersive/` and are loaded independently
from the UI. The manifest is intentionally small so new scenarios can be added
without changing Vue components.

## Architecture reuse

- `requestTutorTurn` and the existing roleplay prompt provide the AI character.
- `ConversationSession` persists the transcript and keeps existing learner data safe.
- `useSpeakingPractice` provides optional voice input with an editable transcript.
- `SpeechButton` provides character/expression playback through existing TTS.
- `evidenceForTurn`, performance, and mistake stores receive the same evidence as
  Conversation Tutor. Choice actions are visibly assisted and are not represented
  as independent speaking evidence.
- `immersiveProgress` stores attempts/completions locally and supports replay.

## Interaction model

Learners can select a scenario, read optional Persian support, use a decision branch,
type an open response, or record and edit a voice response. Natural, Gentle, and
Teacher feedback modes remain the existing Conversation Tutor modes.

## Deliberate limitations

This phase does not claim real-time streaming, phoneme-level pronunciation scoring,
or a single fluency percentage. Scenario completion is a lightweight task-completion
signal; detailed communication assessment remains a follow-up increment. AI provider
failure preserves the saved conversation and shows a retryable error.
