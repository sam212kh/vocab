# QA strategy

Required layers:

1. Pure unit tests for meaning normalization, evidence, curriculum, SRS and validation.
2. Integration tests for vocabulary → Hard Words → recall → production → transfer.
3. Browser tests for onboarding, lesson continuation, RTL/LTR, selection lookup, audio failures and mobile layouts.
4. Production build and typecheck on every workstream.

Current automated baseline after this work: full Vitest and production build pass. Browser coverage is incomplete and is not represented as complete acceptance.

