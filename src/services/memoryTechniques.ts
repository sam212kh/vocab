import type { SessionMode } from './hardWordsSession'

/**
 * Memory-training techniques (brief §4). Each is a different way of
 * framing the SAME word occurrence, not a separate page — the Memory Lab
 * UI reads this to decide what's hidden/shown/asked for Step 1 (Recall).
 *
 * - active-recall:       show the word, hide the meaning, ask for the meaning.
 * - reverse-recall:      show a Persian meaning, hide the word, ask for the word.
 * - audio-recall:        play the word's audio before showing any text, ask to identify it.
 * - context-recall:      show an example sentence, ask what the target word means IN that context.
 * - sentence-production: skip straight to "use it in a sentence" (Step 6 is the point, not a gate).
 */
export type MemoryTechnique = 'active-recall' | 'reverse-recall' | 'audio-recall' | 'context-recall' | 'sentence-production'

/** The learner's own subjective read on one word, right after Step 7. Never treated as exercise evidence — see docs/HARD_WORDS_MEMORY_LAB.md. */
export type SelfAssessment =
    | 'easy'
    | 'difficult'
    | 'forgot'
    | 'knew-meaning-not-pronunciation'
    | 'knew-but-no-sentence'

const STANDARD_ROTATION: MemoryTechnique[] = ['active-recall', 'reverse-recall', 'context-recall']
const INTENSIVE_ROTATION: MemoryTechnique[] = ['active-recall', 'reverse-recall', 'audio-recall', 'context-recall', 'sentence-production']

/**
 * Picks a technique for one word occurrence. Performance (the learner's
 * own last self-assessment of THIS word) always wins over the rotation:
 * a word they just said they forgot gets the most direct, least-scaffolded
 * technique next; a pronunciation gap routes to audio; a sentence gap
 * routes to production practice. Quick sessions never rotate — there's no
 * time budget for it.
 */
export function pickTechnique(occurrenceIndex: number, lastAssessment: SelfAssessment | null, mode: SessionMode): MemoryTechnique {
    if (lastAssessment === 'forgot') return 'active-recall'
    if (lastAssessment === 'knew-meaning-not-pronunciation') return 'audio-recall'
    if (lastAssessment === 'knew-but-no-sentence') return 'sentence-production'

    if (mode === 'quick') return 'active-recall'

    const rotation = mode === 'intensive' ? INTENSIVE_ROTATION : STANDARD_ROTATION

    return rotation[occurrenceIndex % rotation.length]
}

export const SELF_ASSESSMENT_OPTIONS: SelfAssessment[] = [
    'easy',
    'difficult',
    'forgot',
    'knew-meaning-not-pronunciation',
    'knew-but-no-sentence',
]
