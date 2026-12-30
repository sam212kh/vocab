import type { Example, SynonymSense, Word } from '../types/vocabulary'

/**
 * Multi-meaning display (SRS multi-meaning fix). Root cause of the
 * "only one Persian meaning shown" bug was two-fold:
 *
 * 1. `services/vocabulary.ts`'s `normalizeSynonym` used to keep only
 *    `value[0]` (the English synonym), silently dropping `value[1]`
 *    (its Persian gloss) — real data the content authors provided,
 *    discarded at the parser before anything downstream ever saw it.
 *    Fixed directly in that file; `Word.synonyms` is now `SynonymSense[]`.
 * 2. Every SRS/Practice/Review screen rendered `word.meaning` as one raw
 *    string — even where it already held multiple senses joined by "؛"
 *    (e.g. "به دست آوردن؛ موفق شدن"), it was never split into a list.
 *
 * Everything here is a pure function over data that already exists on the
 * Word — nothing is generated or guessed. A word with one verified meaning
 * returns one meaning; this never pads to a target count.
 */

const SENSE_SEPARATORS = /[؛;]/

/**
 * Synonym glosses additionally use "،" (Persian comma) to list alternate
 * phrasings of that one synonym (e.g. "اختصاص دادن، تخصیص دادن" for
 * "assign") — never splitting on it merged every alternate phrasing of
 * every synonym into one unreadable, duplicate-laden blob (see getMeanings).
 * The primary `meaning` field deliberately keeps the narrower separator set:
 * it also uses "،" for ordinary descriptive punctuation within one sense
 * (e.g. "افزایش قابل‌توجه، مخصوصاً حقوق یا قیمت"), so splitting it on comma
 * would fabricate nonsense fragments.
 */
const SYNONYM_SENSE_SEPARATORS = /[؛;،]/

function splitSenses(value: string, separators: RegExp): string[] {
    const seen = new Set<string>()
    const senses: string[] = []

    for (const raw of value.split(separators)) {
        const sense = raw.trim()
        const key = sense.toLowerCase()

        if (sense && !seen.has(key)) {
            seen.add(key)
            senses.push(sense)
        }
    }

    return senses
}

/** Splits the raw `meaning` field into its individual senses, trimmed, deduped, non-empty. */
export function splitPrimarySenses(meaning: string): string[] {
    return splitSenses(meaning, SENSE_SEPARATORS)
}

/** Splits one synonym's `meaning` gloss into its individual alternate phrasings, trimmed, deduped, non-empty. */
export function splitSynonymSenses(meaning: string): string[] {
    return splitSenses(meaning, SYNONYM_SENSE_SEPARATORS)
}

export interface MeaningEntry {
    text: string
    /** 'primary' = from the word's own `meaning` field; 'synonym' = a distinct Persian gloss from `synonyms`. */
    source: 'primary' | 'synonym'
}

/** Persian-aware identity for duplicate glosses; display text remains untouched. */
function meaningKey(value: string): string {
    return value
        .normalize('NFC')
        .replace(/[يى]/g, 'ی')
        .replace(/ك/g, 'ک')
        .replace(/[\u064B-\u065F\u0670]/g, '')
        .replace(/\u200C/g, ' ')
        .replace(/[؛،؟!.,]/g, '')
        .replace(/\s+/g, ' ')
        .trim()
        .toLowerCase()
}

/**
 * Every distinct authored Persian meaning for a word: every distinct sense in
 * `meaning`, then any synonym glosses not already covered. There is no
 * arbitrary default cap: a word's verified data is the source of truth.
 * Order is preserved (primary senses first, in their original order; then
 * synonyms, in their original order) — never reordered by "usefulness",
 * since there's no real signal for that beyond authoring order.
 */
export function getMeanings(
    word: Pick<Word, 'meaning' | 'synonyms'>,
    max = Number.POSITIVE_INFINITY
): MeaningEntry[] {
    const seen = new Set<string>()
    const entries: MeaningEntry[] = []

    for (const sense of splitPrimarySenses(word.meaning)) {
        const key = meaningKey(sense)

        if (seen.has(key)) continue
        seen.add(key)
        entries.push({ text: sense, source: 'primary' })

        if (entries.length >= max) return entries
    }

    for (const synonym of word.synonyms) {
        for (const sense of splitSynonymSenses(synonym.meaning)) {
            const key = meaningKey(sense)

            if (seen.has(key)) continue
            seen.add(key)
            entries.push({ text: sense, source: 'synonym' })

            if (entries.length >= max) return entries
        }
    }

    return entries
}

/** Every meaning on one line, Persian-comma-separated — never a numbered/bulleted list; a word's several glosses are one meaning phrased several ways, not separate meanings. */
export function formatMeaningsInline(meanings: readonly (MeaningEntry | string)[]): string {
    return meanings.map(entry => (typeof entry === 'string' ? entry : entry.text)).join('، ')
}

/** The single sense shown as the bare "what's the word?" prompt — always the first primary sense. */
export function primaryMeaning(word: Pick<Word, 'meaning'>): string {
    return splitPrimarySenses(word.meaning)[0] ?? word.meaning.trim()
}

export interface ReviewPrompt {
    /** The Persian text to show as the main prompt. */
    text: string
    /** Every authored Persian meaning available for this word, in source order. */
    meanings: string[]
    /** True when another word in the pool shares the exact same primary meaning. */
    isAmbiguous: boolean
    /** A real example from this word's own data, shown as a smaller supporting line only when ambiguous. */
    contextExample: Example | null
}

/**
 * Different English words sometimes share the same bare Persian meaning
 * (obtain/achieve/acquire/gain all gloss close to "به دست آوردن"). Rather
 * than inventing a short collocation phrase that isn't in the data, an
 * ambiguous word's prompt is the primary meaning PLUS one of its own real
 * example sentences as a disambiguating context line — never a fabricated
 * phrase, and never silently presenting an ambiguous bare prompt either.
 */
export function pickReviewPrompt(word: Word, pool: readonly Word[]): ReviewPrompt {
    const text = primaryMeaning(word)
    const meaningEntries = getMeanings(word)
    const meanings = meaningEntries.map(entry => entry.text)
    const normalizedSelf = word.word.trim().toLowerCase()

    /* Ambiguity is a property of the rendered cue (every meaning shown, not
     * just the primary one): two words with different primary senses can
     * still collide once their synonym glosses are merged into one inline
     * cue (e.g. "secure" glosses "به دست آوردن" as a synonym sense, exactly
     * "attain"'s primary sense) — checked against the full set on both
     * sides, not just this word's own meanings against others' primaries. */
    const ownKeys = new Set(meaningEntries.map(entry => meaningKey(entry.text)))
    const isAmbiguous = pool.some(other => {
        if (other.word.trim().toLowerCase() === normalizedSelf) return false
        return getMeanings(other).some(entry => ownKeys.has(meaningKey(entry.text)))
    })

    const contextExample = isAmbiguous ? (word.examples.find(example => example.english && example.persian) ?? null) : null

    return { text, meanings, isAmbiguous, contextExample }
}

/** Distinct English synonyms with a real Persian gloss — used where only "also known as" chips make sense (not a full meanings list). */
export function glossedSynonyms(synonyms: readonly SynonymSense[]): SynonymSense[] {
    return synonyms.filter(synonym => synonym.word && synonym.meaning)
}
