import type { ContentMetadata } from './vocabulary'

export type SpeakingStepKind = 'repeat' | 'open'

export interface SpeakingStep {
    kind: SpeakingStepKind
    /**
     * repeat: the model sentence to say (transcript compared against it —
     * transcription accuracy, NOT phoneme-level pronunciation quality).
     * open: the question to answer freely (transcript recorded, never scored).
     */
    prompt: string
    promptPersian?: string
    /** For open steps: phrases the learner can lean on. */
    usefulPhrases?: string[]
    /** Optional learner-facing objective; absent content keeps the existing prompt-only contract. */
    objective?: string
}

export interface SpeakingTopic extends ContentMetadata {
    id: string
    title: string
    titlePersian?: string
    description?: string
    descriptionPersian?: string
    steps: SpeakingStep[]
}

export interface SpeakingManifest {
    version: number
    topics: SpeakingTopic[]
}
