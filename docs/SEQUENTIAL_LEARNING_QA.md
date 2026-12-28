# Sequential Learning QA

## Automated checks

Added `src/services/guidedLearning.test.ts` covering:

- multiple-meaning eligibility;
- Learn → Practice → Meaning Recall ordering;
- incomplete lessons not being marked complete;
- completion after each required evidence context exists.

Also verified the existing Meaning Recall and lesson-progress suites.

Latest targeted result: 31 tests passed. The final full suite passed with 74
test files and 860 tests. The production build passed with only pre-existing
Vite dynamic/static import warnings.

## Manual/browser checklist

Run on 360px, 390px, and 1280px:

1. Open Dashboard as a new learner; Continue Learning opens the first guided
   lesson.
2. View all Learn expressions; confirm Practice is the single next action.
3. Complete Practice; confirm the lesson route is the next hand-off.
4. Confirm Meaning Recall appears only for lessons with multiple verified
   meanings.
5. Complete Meaning Recall; confirm the next lesson becomes available.
6. Refresh during Learn and confirm the existing expression bookmark resumes.
7. Open CourseView; confirm future lessons are locked and explain why.
8. Open a completed lesson again; confirm review remains possible.
9. Verify RTL Persian and LTR English layout.

## Remaining QA gap

This environment's Playwright Chromium could not launch because its host
sandbox failed with `sandbox_host ... Operation not permitted`. Browser checks
therefore remain pending in CI or a production-like browser environment; no
browser success is claimed here.
