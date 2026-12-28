# Hard Words Integration

The existing Pinia `hardWords` store remains the single source of truth and the existing versioned local-storage repository remains the persistence layer.

## Save behavior

`WordMeaningsBlock` passes `getMeanings(...).map(entry => entry.text)` to `HardWordButton`. The button stores the complete verified set as the existing `meaning` string, preserving compatibility with older records and Hard Words screens.

The source keeps `module`, `courseId`, `lessonId`, and the selected sentence. `HardWordSource.contexts` records additional contexts for later encounters of the same normalized lexical key.

## Duplicate behavior

Duplicate detection is case-insensitive and whitespace-trimmed. It is based on the canonical stored word, never on display formatting. A duplicate does not create a second row; its new context is merged and de-duplicated.

Legacy records continue to migrate through the existing repository migration. Missing context arrays are optional and do not change existing learner data.
