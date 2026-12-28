# Global Word Lookup Route Audit

The lookup is mounted once in `App.vue`, above `RouterView`, so it remains available during route changes without route-specific registration. The matrix below records the rendered English surface audited and the expected behavior.

| Route | Rendered English content | Lookup status | Notes |
|---|---|---|---|
| `/` | Dashboard cards, activity labels | Shared global | Controls remain excluded; selectable descriptions work. |
| `/courses/:courseId`, `/lessons`, `/courses/:courseId/lessons/:lessonId` | Course and lesson content | Shared global | Lesson-specific vocabulary also has existing lookup affordances. |
| `/practice`, `/meaning-recall`, `/quiz`, `/cloze`, `/listen-guess`, `/matching`, `/listen-repeat`, `/review`, `/session` | Exercises, prompts, feedback, vocabulary | Shared global | Answer fields and controls are excluded. |
| `/hard-words` | Saved words, examples, review content | Shared global | Existing save/remove behavior is preserved. |
| `/grammar` | Explanations and examples | Shared global | Runtime selection uses fallback when not in vocabulary. |
| `/reading` | Reading passage and vocabulary | Shared global + existing key-vocabulary lookup | Sentence context is retained. |
| `/listening`, `/listen-repeat` | Transcript and exercise text | Shared global | Dynamic transcript text is covered. |
| `/speaking-practice`, `/guided-speaking`, `/conversation`, `/coach`, `/immersive` | Prompts, AI responses, conversation text | Shared global | AI/runtime text shows explicit not-found when absent locally. |
| `/real-life`, `/career-english` | Scenario and career content | Shared global | Existing career save controls remain usable. |
| `/daily-journey`, `/learning-path` | Journey steps, generated examples | Shared global | No navigation is needed to inspect/save. |
| `/writing` | Prompts, submissions, feedback | Shared global | Textareas and editable response fields are excluded. |
| `/assessment`, `/placement` | Assessment prompts and feedback | Shared global | Answer controls are excluded. |
| `/progress`, `/skills`, `/profile`, `/ai-settings`, `/onboarding` | Explanatory labels/content | Shared global | No English content is made interactive solely for lookup. |

The global listener is intentionally not claimed as a separate visual integration on every route: actual text selection is the integration point, while pre-existing buttons remain available where a route already offers structured vocabulary lookup.
