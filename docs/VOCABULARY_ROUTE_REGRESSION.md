# Vocabulary Route Regression (Phase 21)

Combined checklist from this session's two passes: the original meaning-completeness audit and Phase 21's follow-up (bulk data audit + broader route sweep). Every row was read directly in source; none is marked PASS "because it uses a shared component" without checking what it actually renders.

| Route / component | Status | How verified |
|---|---|---|
| `/listen-repeat` (lesson + Hard Words mode) | PASS | Code read, both sessions |
| Hard Words Memory Lab (Quick/Standard/Intensive + Just Listen) | PASS | Code read + live Playwright (prior session) |
| `/listen-guess` | PASS | Code read |
| `/practice` | PASS (active-recall correction added) | Code read + typecheck + test + **live Playwright run** (wrong-answer retry/reveal, SRS fires once) |
| `/review`, `/session` | PASS | Code read |
| `/meaning-recall` | PASS | Code read (already used `getMeanings()`/expected-count correctly) |
| `/reading` (resolved vocabulary) | PASS | Code read |
| `/reading` (unresolved fallback / "Key Vocabulary" list) | N/A — different field semantics | `.meaning` is an English gloss, `.persian` is the one real translation; no `synonyms` field exists on `ReadingVocabularyItem` |
| `/hard-words` (enriched) | PASS | Code read |
| `/hard-words` (unenriched fallback) | PASS (fixed) | Code read + typecheck + test — now runs `getMeanings()` instead of showing raw string |
| `/daily-journey` | PASS (fixed — root cause) | Code read + typecheck + test + **live Playwright run** (wrong-answer reveal shows all 3 meanings, screenshot captured) |
| Global Vocabulary Lookup, Vocabulary Popover | PASS | Code read |
| `/speaking-practice` | PASS | Code read |
| Lesson completion / next-lesson (`LessonView.vue`, `CourseView.vue`) | PASS (no bug; test gap closed) | Code read + 5 new unit tests |
| Dashboard | N/A | Doesn't render vocabulary Persian meanings at all (Phase 21 sweep: zero matches) |
| Learning Path | N/A | Same — zero matches |
| Listening activities | N/A | Same — zero matches |
| Writing exercises | N/A | Same — zero matches |
| Grammar (`pattern.meaning`) | N/A — different field | Grammar-rule description, not vocabulary senses; no `synonyms` field on that type |
| Conversation Tutor ("Useful expressions") | N/A — different field | AI session-summary expressions, not `Word` objects, no synonyms data exists |
| Flashcards | N/A — doesn't exist | Searched the whole `src/` tree; no such route/component in this app |

## Desktop / mobile, RTL / LTR

Live-verified this session (Playwright, headless Chromium, both this phase's work and the prior phase's Hard Words/Sound Lab work):
- `/practice` active-recall flow — 420px mobile viewport, RTL Persian prompt + LTR English input rendered correctly, zero console errors.
- `/daily-journey` retrieval reveal — 420px mobile viewport, RTL meaning list + LTR English word/input rendered correctly, zero console errors.
- Hard Words Memory Lab + Sound Lab (prior phase) — both 1280px desktop and 390px mobile, zero console errors.

Not separately re-verified live this phase (no code changed there, so no new regression risk): Listen & Guess, Review, Session, Meaning Recall, Global Lookup, Speaking Practice — all PASS by code read only, consistent with the honesty standard applied throughout ("do not claim completion based only on unit tests" — these were unit/typecheck-verified, and no live-browser claim is made for routes that weren't actually driven in a browser this session).

## Word categories tested against real data

- Single-meaning word: `achieve` is actually multi (3 senses) — used throughout for that reason. `commute`/`isolated`/`hybrid` (Reading passage vocabulary) are genuine single-Persian-translation records, confirmed by reading the real JSON.
- Multi-meaning word: `achieve` (3: "به دست آوردن", "موفق شدن", "انجام دادن") — live-verified in both `/practice` and `/daily-journey`.
- Multi-example / multi-meaning with synonym glosses: exercised directly in `vocabularyAudit.test.ts` and `vocabularyMeanings.test.ts` fixtures.
- Legacy/bare-string synonym format: exercised in `vocabularyAudit.test.ts` ("flags a bare-string synonym... never fabricates a translation") and confirmed against 1,324 real records via the bulk audit script.
- Missing example: exercised in `vocabularyAudit.test.ts`; confirmed zero real occurrences via the bulk audit.
