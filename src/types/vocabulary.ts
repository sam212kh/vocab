import type { StoredFsrsState } from '../services/spacedRepetition'

export interface Example {
    english: string
    persian: string
}

/**
 * An English synonym with its own Persian gloss, when the content provides
 * one (`["acquire", "کسب کردن"]` in the raw JSON). `meaning` is '' for the
 * legacy plain-string form (`"acquire"`, no gloss) — never invented.
 */
export interface SynonymSense {
    word: string
    meaning: string
}

export interface Word {
    courseId: string
    lessonId: string
    word: string
    /** Canonical dictionary form when this record is an inflected surface form. */
    lemma?: string
    meaning: string
    level: string
    pos: string
    synonyms: SynonymSense[]
    /** Explicit forms that may be blanked when the headword is inflected. */
    clozeVariants?: string[]
    examples: Example[]
    miniContext: string
    /** Author-provided collocations; absent when the source content has none. */
    collocations?: string[]
    /** Author-provided related expressions; never generated at runtime. */
    relatedExpressions?: string[]
    /** Author-provided usage guidance, when available. */
    usage?: string
    /** Reviewed context-specific senses, kept separate from the general meaning list. */
    contextMeanings?: { context: string; meaning: string }[]
    icon?: string
}

export type WordStatus =
    | 'new'
    | 'learning'
    | 'reviewing'
    | 'mastered'

export interface WordProgress {
    wordId: string
    courseId: string
    lessonId: string
    status: WordStatus
    level: number
    pos: string
    correctAnswers: number
    wrongAnswers: number
    streak: number
    lastReviewedAt: number | null
    nextReviewAt: number | null
    practicePriority: number
    easeFactor: number
    intervalDays: number
    /** Mistake-driven recovery state, persisted with the existing SRS record. */
    recovery?: VocabularyRecovery
    /** FSRS migration "expand" stage: present once stored, not yet scheduled from. */
    fsrs?: StoredFsrsState
}

export type VocabularyRecoveryStatus =
    | 'needs_review'
    | 'in_progress'
    | 'recovered'
    | 'scheduled_review'

export interface VocabularyRecovery {
    surfaceForm: string
    lemma: string
    meaning: string
    pos: string
    examples: Example[]
    sourceRoute: string
    sourceSessionId: string
    sourceContexts: string[]
    firstIncorrectAt: number
    lastIncorrectAt: number
    incorrectAttemptCount: number
    status: VocabularyRecoveryStatus
    lastIndependentRetrievalAt: number | null
    nextReviewAt: number | null
    assistedAttemptCount: number
}

export type SkillTag =
    | 'vocabulary'
    | 'grammar'
    | 'listening'
    | 'speaking'
    | 'reading'
    | 'writing'
    | 'pronunciation'

export type DomainTag =
    | 'general'
    | 'business'
    | 'technical'
    | 'academic'
    | 'travel'

/**
 * Optional content metadata, shared by lessons and courses. Every field is
 * optional and additive — existing manifest/lesson JSON keeps working
 * untouched with none of these set. `cefrLevel` is a free-form string
 * (e.g. "A1-A2") rather than a strict CefrLevel union because most existing
 * content only has a reliable range, not a single verified level — do not
 * tighten this without a real basis for the precision.
 */
export interface ContentMetadata {
    cefrLevel?: string
    skillTags?: SkillTag[]
    domainTags?: DomainTag[]
    difficulty?: number
    learningObjectives?: Objective[]
    estimatedDuration?: number
}

/**
 * A learning objective. A plain string (legacy) gets a derived id; the object form carries an
 * explicit id so exercises can point at it (`Exercise.objectiveId`) without relying on wording.
 */
export type Objective = string | ObjectiveDef

export interface ObjectiveDef {
    id: string
    text: string
    textPersian?: string
}

export interface LessonManifest extends ContentMetadata {
    id: string
    title: string
    subtitle?: string
    file: string
    type: 'batch' | 'lesson'
    courseId?: string
    images?: string[]
}

export interface CourseManifest extends ContentMetadata {
    id: string
    title: string
    description?: string
    level?: string
    lessons: LessonManifest[]
}

export interface Manifest {
    version: number
    courses: CourseManifest[]
}
