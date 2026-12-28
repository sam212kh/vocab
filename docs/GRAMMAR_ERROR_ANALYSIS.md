# Grammar Error Analysis

`grammarErrorAnalysis.ts` provides a small explainable classifier and recurring-error aggregator. Authors attach `errorTags` such as `tense`, `auxiliary`, `agreement`, `article`, `wordOrder`, `conditional`, or `passive` to an exercise. A failed result is classified only when it is actually wrong; successful answers never create an error.

Recurring recommendations require repeated observations and return the tag, count, affected topics, and a plain-language repair strategy. This is intentionally evidence-driven and does not infer a weakness from level or from one mistake. Existing `skillGap` and `mistakes` stores remain the recommendation consumers.
