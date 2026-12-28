# Curriculum architecture

The implemented curriculum services use CEFR metadata where it exists and do not infer completion from a label alone. Vocabulary currently has 7 courses and 6,858 entries. Grammar, reading, writing, speaking, integrated topics and guided learning have separate content manifests plus shared evidence/planning adapters.

Required future hierarchy:

`CEFR level → course → unit → lesson → learning steps → activities`

The current repository does not provide sufficient authored content and assessment evidence to claim complete C1 coverage.

