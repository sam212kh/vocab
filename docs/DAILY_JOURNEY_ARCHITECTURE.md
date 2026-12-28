# Daily Journey Architecture

Daily Journey continues to use the existing `journeyPlanner`, `journeyContent`, Pinia stores, SRS scheduler, evidence ledger, and persistence repository.

`loadEssentialContentSnapshot()` supplies only due/new vocabulary required for a safe first activity. `loadContentSnapshot()` remains the complete planner snapshot and runs as background enrichment. Once it resolves, `journeyStore.extendSession()` appends only new pending activities to the active session; it does not replace the learner's current activity or duplicate activity ids.

The planner remains deterministic and owns curriculum ordering, due-review priority, no-repeat behavior, stage balance, and duration fitting. The view only controls when planner inputs become available.

AI sentence evaluation remains optional at activity time. TTS is activity-time playback, not initialization.
