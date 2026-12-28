# Phase 9 — Learning Intelligence & Personalization

Local implementation only. Nothing here is committed, pushed or deployed. Evidence is analysed by pure, deterministic functions; AI is used only where it already was (sentence evaluation) and never decides mastery.

## 1. Architecture audit (before)
- `PerformanceEvent` (capped 2000), the Journey store's `evidence` records and the single SM-2 SRS (`wordProgress`) existed side by side. None recorded *independence* or *item-level stage*.
- SRS `status: 'mastered'` is set by `streak >= 5`. It is a scheduling label, not proof of recall.
- The Journey planner could schedule recall for phrases the learner had never seen.
- No place existed to say "this answer was hinted / AI-assisted / unverified".

Decision: add **one additive ledger** fed from the SRS choke point and Journey, put all analysis in pure functions, extend `planJourney` rather than writing a second planner, and leave SM-2 and `LearnerProfile` untouched.

## 2. Files
**Created** — `src/types/{evidence,skillGap,transfer}.ts`; `src/services/{evidenceEngine,evidenceBridge,evidenceMigration,skillGap,retention,transfer,transferContent,learningIntelligence,vocabularyMastery,progressOverview,insights,contentGap}.ts`; `src/stores/learningEvidence.ts`; `src/composables/useEvidenceRecorder.ts`; `src/views/ProgressView.vue`; `src/components/progress/{DimensionRow,CompareBars}.vue`; `public/data/transfer/patterns.json`; `scripts/content-gap-{load,report}.mjs`; `docs/CONTENT_GAPS.md`; tests next to each service/store plus `tests/transferContent.test.ts`.
**Modified** — `stores/wordProgress.ts` (optional evidence argument), `types/journey.ts`, `services/{journeyPlanner,journeyContent,recentActivity}.ts`, `views/JourneyView.vue`, the exercise views (Quiz, Matching, Cloze, Practice, Session, Review, ListenGuess, Grammar, Lesson, RealLife), `LearnStage.vue`, `App.vue`, router (`/progress`), sidebar, Dashboard link.

## 3. Evidence engine
Ledger key `english-upgrade-learning-evidence` (versioned, additive, corruption-tolerant). Items are keyed `lex:<text>`, `exercise:<id>`, `grammar:<topic>`, `pattern:<id>`. Each entry: `{t, mode (view|recognition|recall|production|application), ok, independent, verified, ctx?, skill?, q?}`; 40 entries per item, 3000 items.
Only **independent AND verified successes** move a stage or confidence. Unknown independence defaults to *not independent*. Viewing is `view` with `ok: null`.

## 4. Classification and confidence (`EVIDENCE_RULES`)
Strict ladder Exposed → Recognized → Recalled → Produced → Applied → Retained.
| Stage | Rule | Rationale |
|---|---|---|
| recognized | weighted ≥ 3 (recognition 1, others 2) | a 4-option guess succeeds 1/4; three in a row by chance ≈ 1.6% |
| recalled | ≥ 2 independent successes on ≥ 2 days | one correct answer is never mastery; a second day rules out same-session priming |
| produced | ≥ 2 successes with ≥ 2 distinct prompts | one prompt can be memorised |
| applied | ≥ 2 successes in ≥ 2 distinct transfer contexts | transfer needs different situations |
| retained | independent success ≥ 7 days after the first recall success | retention is demonstrated after a gap |
A stage is lowered when 2 of the last 3 attempts fail (contradiction). Confidence is the Wilson lower bound (z = 1.28), recency-weighted (14-day half-life), ×0.6 when evidence conflicts. These constants are reasoned, **not calibrated on real learner data**.

## 5. Skill gap analysis (10 dimensions)
Vocabulary recognition/recall, sentence construction, grammar accuracy, listening, reading, writing, speaking fluency, natural expression, contextual usage. A dimension is classified only with **≥ 8 independent observations over ≥ 2 days**: strength if the Wilson lower bound ≥ 0.70, weakness if the upper bound < 0.70, else developing. Trend needs ≥ 4 observations on each side and a ±15-point change. Confusion patterns (the five listed) need strong evidence on both sides (≥ 70% vs ≤ 55%, difference ≥ 20). Anything less reports "not enough evidence" with the count and a recommended activity only for confirmed weaknesses.

## 6. Adaptive planner (`planJourney`)
Gated on `input.evidence`; without it the legacy path is unchanged (the 16 legacy planner tests still pass). With it: due reviews → short introduction (`new-material-intro`, exposure only, ≤ 4 phrases) → recognition → recall (only of phrases already introduced) → production → contextual application → speaking. A recognition-dominated session is avoided, a confirmed weakness can displace recognition even in a quick session, the session duration is respected, and missing content is stated in `plan.notes`.

## 7. SRS / Journey integration
`recordCorrect/recordWrong(word, course, lesson, evidence?)` write to the ledger only when the caller describes the attempt; SM-2 fields are identical with or without it (tested). Journey records convert through `evidenceBridge` (voice/fluency are excluded; basic non-AI checks are `verified: false`). The Journey uses the same SRS — no second scheduler.

## 8. Transfer
Five patterns (polite request, ask for help, ask existence, ask quantity, usual habit), 25 situations, levels 1–3, bilingual. A pattern unlocks only after an **anchor expression** is at recalled+ stage. Tasks are *situation + goal* prompts (checked not to contain the pattern wording). Level rises with every 2 successful contexts; a failed context retries after 1 day. With AI off, a basic length-and-pattern check runs and its result is stored **unverified**, so it can never reach "applied".

## 9. Delayed retention
Horizons 1/3/7/14 days, tolerance 0.9·h. Statuses pending / due / missed / retained / lost; the first delayed test decides. More than 7 days overdue is a *missed review*. Metrics are kept separate: immediate success, delayed recall, independent production, contextual transfer. SRS "mastered" with no independent evidence is shown as a warning, never as retention.

## 10. Dashboard (`/progress`, English + Persian)
Insights (each with "Why am I seeing this?"), Journey activity (no overall percentage; minutes capped at 90 per session and Journey-only), 10-dimension skill analysis with recognition-vs-recall and production-vs-fluency comparisons (shown only when both sides have enough evidence), vocabulary by evidence (newly introduced, currently learning, due, independently recalled, independently produced, used in new contexts, retained), retention table and transfer progress.

## 11. Content gap report
`node scripts/content-gap-report.mjs --out docs/CONTENT_GAPS.md` (see that file). `priority = impact × 3 + reach`. Highest priority: only 3 taught Real-Life expressions match any transfer pattern, no grammar/listening/reading topic has a speaking step, listening/reading objectives are not linked to exercises, the standup-meeting listening and coffee-with-a-friend reading topics are recognition-only, Hard / Very Hard / 504 contexts are boilerplate.

## 12. Test and build results
- `vue-tsc -b` clean; `vite build` OK (ProgressView chunk 22 KB / 8 KB gzip, lazy).
- Vitest **647 / 647** (55 files). New: evidence engine 34, bridge 12, skill gap 26, retention 39, transfer 20, planner adaptive 25, intelligence 3, progress views 13, content gap 19, reliability 33, ledger/SRS stores.
- `test:ai` 50/50, `test:assessment` 19/19, `test:tts` 5/5.
- Browser (Playwright, isolated port 5273, stub AI gateway): nav audit 40/40 (25 destinations), learn 37/37, practice 31/31, real-life 19/19, keyboard 10/10, smoke 49/49, smoke81 42/42, Journey 3 flows, **progress page 28/28** (360/390/1280, empty and corrupt ledger), **Phase 9 Journey 33/33** (intro, transfer, AI off).
- Not passing: `mobile_check.py` and `new_modules_check.py` are pre-Phase-8.3 scripts that click removed UI (the `✕` button, "Practice →"). The flows they covered are exercised by the suites above. (`journey_check.py`, also stale, was updated and passes; these two still fail on the removed UI.)

Defects found and fixed while testing: the "Need a hint?" button was 16 px tall; the Introduction step was labelled "Recognition"; the pattern regexes were dropped between the intelligence layer and the basic check (a correct "Could we get…" was recorded as a failure); the legacy note was lost when live evidence already existed.

## 13. Limitations
- Legacy SRS counters carry no timing or independence, so they become one exposure plus a `legacy` note, never successes. Existing learners start at "exposed" and earn stages going forward.
- Journey records lack `courseId`, so backfilled item kinds are advisory.
- Thresholds are documented but unvalidated; retention data only exists 1–14 days after the ledger starts.
- Voice work is not recorded (typed work never creates speaking evidence, and voice quality is not scored).
- Transfer reach is thin: 5 patterns and only 3 matching taught expressions. The generic sentence evaluator can still say "target phrase not used" for a valid pattern wording.
- Dashboard dimension explanations are English; Persian covers labels and insights. The Persian text has not been reviewed by a native speaker.
- Time is tracked for Daily Journeys only.
- CEFR is never inferred; only author tags are counted.
- Browser checks used a stub AI gateway, not a real model.

## 14. Recommended next phase
Content before more engine: add typed-response exercises to recognition-only topics, link exercises to objectives, author varied contexts for Hard / Very Hard / 504, and add transfer patterns plus the expressions that anchor them. Then calibrate `EVIDENCE_RULES` against a few weeks of real use and have the Persian insight copy reviewed.
