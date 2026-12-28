# Grammar Skill Transfer

Grammar topics can declare bilingual tasks for `speaking`, `writing`, or `conversation`. `transferTasksFor` adapts them into prompts for the existing modules, while `grammarTransferEvidence` emits the existing `pattern:*` application evidence with context, modality skill, verification, and independence.

The writing path continues to use `WritingEvaluator`/AI Gateway and preserves the learner’s original text. The speaking/conversation paths continue to use their existing evaluators and evidence rules; Grammar supplies the target pattern and context rather than forcing a sentence into an unnatural conversation.
