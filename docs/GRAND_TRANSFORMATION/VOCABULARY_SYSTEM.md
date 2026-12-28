# Vocabulary system

The authoritative meaning path is:

`Word.meaning + glossed Word.synonyms → getMeanings() → WordMeaningsBlock`

The current data audit found 6,858 vocabulary entries, 8,999 distinct authored Persian meaning records, 9,886 examples, zero entries with no meaning, and 93 records containing duplicate glosses that the presentation layer deduplicates.

The global selection lookup added in this work reuses the same full-word resolver and Hard Words store. It preserves selected context for content that is not in the vocabulary library.

