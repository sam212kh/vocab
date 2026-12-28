# Daily Journey Initialization Lifecycle

1. Route mounts and renders the Journey shell immediately.
2. An interrupted active session is detected from the existing journey store and offered for resumption without regeneration.
3. For a new session, essential learner state is read from existing stores and due words are computed from the existing SRS store.
4. The vocabulary manifest and due/candidate lesson files load concurrently through existing cached loaders.
5. The planner creates the first valid local activity.
6. The session is persisted and the activity becomes interactive.
7. Full grammar, scenario, listening, career, transfer, and cross-skill content loads in the background.
8. Pending activities are appended if the learner is still in the active session. Completed progress is never rewritten.

There is no artificial delay and no optional network service on the critical path.
