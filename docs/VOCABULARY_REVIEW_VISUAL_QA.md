# Vocabulary Review Visual QA

## Browser evidence

The Playwright visual harness is `/tmp/vocabulary_review_visual_qa.py` during local verification. Captures are stored under `/tmp/vocabulary-review-screens/`:

- `review-recall-en-desktop.png`
- `review-reveal-en-desktop.png`
- `review-speaking-ready-en-desktop.png`
- `review-recall-fa-mobile.png`
- `speaking-ready-en-desktop.png`

The inspected screenshots showed no horizontal overflow at 1280×900 or 390×844. The Persian mobile capture displayed all verified meanings in the recall card.

## Required captures

1. Review initial state
2. Recall reveal state
3. Speaking ready state
4. Listening state when the browser recognition API is available
5. Correct result state
6. Incorrect result state
7. Completion state
8. Mobile portrait
9. Desktop layout

Real microphone permission and recognition outcomes require a browser/device with speech recognition support; unsupported-browser rendering is covered deterministically.
