# Phase 11 — Real-World English & Communication Fluency

Date: 2026-11-24

## Audit of existing modules

Phase 11 reuses the existing communication architecture:

| Capability | Existing implementation | Phase 11 use |
| --- | --- | --- |
| Real-life situations | `RealLifeView`, `realLifeContent`, `realLifeProgress` | Structured See → Learn → Practice → Speak → Use flow |
| Conversation practice | `ConversationView`, `conversationService`, `conversations` store | Context-aware tutor turns and roleplay |
| Feedback modes | `FeedbackMode`: natural, gentle, teacher | Learner-selected correction intensity |
| Guided speaking | `GuidedSpeakingView`, `useSpeakingPractice` | Prompted production and voice-only speaking evidence |
| Listening-to-speaking | `RealLifeSpeaking`, existing TTS and speech recognition | Listen, repeat, then produce a related response |
| Transfer | `transferContent`, `transfer`, `journeyEvidence` | Reuse learned expressions in new contexts |
| Adaptation | `skillGap`, `journeyPlanner`, `learningIntelligence` | Recommendations based on independent evidence |
| Progress | `ProgressView`, `skillGap`, retention and transfer stores | Communication evidence section without unsupported fluency claims |

No second conversation tutor, speech engine, evidence ledger, or progress
system was introduced.

## Content coverage snapshot

The current repository contains:

- 37 Real-Life scenarios across 13 categories, including daily routine,
  home, shopping, restaurant, travel, social, phone, services and work.
- 10 Conversation Tutor scenarios covering daily life, travel, workplace,
  professional, technical and interview modes.
- 11 Guided Speaking topics.
- 17 Transfer patterns with 85 contexts.

The Real-Life scenario schema already provides bilingual expressions, natural
examples, comprehension/practice exercises, guided speaking prompts and an
embedded Conversation Tutor roleplay. Content was not bulk-regenerated.

## Implemented in this phase

`communicationProgress.ts` defines six dashboard labels over existing evidence
dimensions:

- Everyday communication
- Conversation participation
- Independent sentence production
- Contextual expression usage
- Listening-to-speaking transfer
- Professional communication

These are evidence views, not arbitrary fluency percentages or CEFR claims.
The dashboard shows “no claim yet” until the existing evidence rules have
enough independent observations. Voice evidence remains transcript-based and
does not claim phoneme-level pronunciation assessment.

## Evidence and adaptation rules

- Typed answers do not create speaking evidence.
- Hints and copied corrections do not count as independent production.
- AI feedback does not by itself assign mastery.
- Skill-gap classifications require the existing minimum observation and
  multi-day rules.
- Insufficient evidence is shown explicitly instead of being converted into a
  guessed score.

## Validation

The new metric definitions have unit coverage. The existing full test suite and
production build should be run before deployment:

```text
npm test
npm run build
```

## Remaining limitations

- Professional communication is currently represented by natural-expression
  evidence, not a separate workplace-only ledger dimension.
- Listening-to-speaking is displayed conservatively because the current
  evidence model does not yet join a specific listening item to a later spoken
  response.
- Conversation summary quality depends on the configured AI provider; fallback
  behavior preserves the session but cannot provide equivalent AI feedback.
- Response latency is not used as a mastery score, by design.

## Recommended Phase 12

Add domain-tagged communication evidence (`daily`, `social`, `professional`)
and a deterministic listening-to-speaking linkage. Then add focused scenario
recommendations using those tags, while retaining the current minimum-evidence
and no-unsupported-score rules.
