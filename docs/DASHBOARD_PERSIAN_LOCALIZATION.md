# Dashboard Persian Localization

## Scope and inventory

The Dashboard was reviewed in `src/views/DashboardView.vue`, together with the
shared `PageHeader` and `StateBlock` components and the data presented by
`learningRecommendation`, `roadmap`, `milestones`, and `recentActivity`.

The inventory covers:

- greeting and localized date;
- streak, learning-path, daily-goal, journey-progress, and continue-learning copy;
- review due/up-to-date states, lesson continuation, recommendation labels and reasons;
- daily progress, XP, milestones, skill progress, vocabulary states, accuracy, and mastery;
- recent activity statuses, activity categories, relative times, quick-access links;
- empty states, progress-bar labels, section labels, buttons, tooltips, and ARIA labels;
- roadmap stage titles/descriptions and milestone titles/descriptions.

All Dashboard-owned static copy now has a `dashboard.*` key, except for learner
content such as lesson titles, vocabulary titles, error-category names, and
unknown activity names. Those values are intentionally preserved as data.

## Architecture used

The existing `useLocale().t(key, params)` helper remains the localization API.
Dashboard presentation code now calls explicit keys rather than relying on the
legacy DOM bridge. Dynamic values use named parameters and select singular or
plural keys explicitly. Counts use `Intl.NumberFormat` with `fa-IR` or `en-US`.
CEFR-like identifiers and XP remain unchanged.

Recommendation records carry optional `labelKey`, `reasonKey`, and
`reasonParams` metadata. The English `label` and `reason` fields remain intact
for existing consumers and tests; Dashboard uses the metadata when available.
Roadmap and milestone records retain their stable IDs and are localized through
ID-derived keys, so learner progress and stored data are unaffected.

## Collision risk removed

The old DOM bridge had a fallback that replaced multi-word entries whenever a
source fragment appeared inside an arbitrary text node. This could alter lesson
titles, vocabulary, or user content. The fallback has been removed. The bridge
still supports exact legacy UI matches and the existing full-string dynamic
patterns, while new Dashboard UI is rendered through `t()` directly.

Regression coverage includes `12 day streak`, `weekday`, and
`My Daily progress lesson`; none is translated as a side effect. An exact
Dashboard key such as `Daily progress` still resolves correctly.

## Components and services changed

- `src/views/DashboardView.vue`: explicit labels, dynamic copy, localized
  counts/durations/date/relative time, roadmap and milestone presentation,
  activity labels, and accessibility labels.
- `src/services/locale.ts`: Dashboard dictionary entries and removal of unsafe
  fragment replacement.
- `src/services/learningRecommendation.ts` and `src/types/learning.ts`:
  localization metadata for recommendation presentation.
- `src/services/locale.test.ts`: Dashboard key, dynamic-formatting, and
  substring-collision tests.

## Tests and build

Passed:

- targeted Vitest: `17/17` tests passed (`locale` and
  `learningRecommendation` suites);
- production build: `vue-tsc -b && vite build` passed.

The build retains pre-existing Vite warnings about modules that are both
statically and dynamically imported; these are not localization errors.

The local Playwright DOM check was attempted for RTL/LTR rendering and live
language switching. This environment could not launch Chromium because its
host sandbox failed (`sandbox_host ... Operation not permitted`), so browser
verification remains pending on a machine with a working Playwright browser.

## Remaining limitations

- The legacy DOM bridge still exists for older views. It now avoids substring
  replacement, but those views should gradually migrate to explicit keys.
- Unknown activity names and learner/content data are intentionally not
  translated automatically; this prevents accidental translation of user data.
- Recommendation error-category names and grammar-topic IDs may remain in
  English until they receive their own typed localization metadata.
- A browser-level RTL/LTR test should be run in CI or on the production-like
  browser environment before release.
