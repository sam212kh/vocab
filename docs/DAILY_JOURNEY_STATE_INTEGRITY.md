# Daily Journey State Integrity

- The existing versioned `english-upgrade-journey` repository remains the only journey-progress store.
- Active sessions are resumed from their persisted `currentIndex` and statuses.
- `extendSession()` refuses completed/missing sessions, preserves the current activity, and de-duplicates by stable activity id.
- Evidence continues through `journeyStore.addEvidence()` and the existing evidence recorder; no SRS scheduling code was changed.
- Vocabulary SRS updates remain in `wordProgress` and occur only from the existing activity answer paths.
- Optional preparation failure does not erase the essential plan or completed evidence.
- Starting a new journey retains the existing documented behavior of replacing an unfinished active session.
