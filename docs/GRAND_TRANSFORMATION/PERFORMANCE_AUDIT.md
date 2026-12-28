# Performance audit

Vocabulary manifest and lesson data use in-memory per-session caching. Hard Words resolution uses bounded concurrent lesson loads and stops once all targets are found. The production build still reports nonfatal Vite static/dynamic import warnings for `wordProgress` and `journey`.

The reported Daily Journey loading problem requires production timing telemetry and browser verification; no artificial delay is introduced. A future workstream should measure planner time, content fetch time, AI time and render time separately.

