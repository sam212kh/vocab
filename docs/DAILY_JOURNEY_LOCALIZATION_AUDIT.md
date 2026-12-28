# Daily Journey Localization Audit

Daily Journey UI copy now uses explicit `useLocale().t()` keys for route headings, essential/background states, length choices, resume/start actions, activity labels, controls, progress, summaries, fallback copy, and speaking/evaluation states.

English learning content remains untouched: planner objectives, prompts, target expressions, model sentences, scenario titles, and learner answers are content and are not passed through DOM-wide replacement. Persian UI labels use RTL inherited from the app root; English content keeps its existing `dir="ltr"`/`lang="en"` boundaries where supplied by child components.

Remaining dynamic planner detail is intentionally summarized in Persian with localized activity labels when the exact authored explanation has no translation key. This avoids displaying raw English interface reasons while preserving the English explanation in English mode.
