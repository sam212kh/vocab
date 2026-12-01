import type { ContentMetadata } from './vocabulary'
import type { Exercise } from './exercise'

export interface GrammarTopicManifest extends ContentMetadata {
    id: string
    title: string
    titlePersian?: string
    /** Topic group for display, e.g. "Tenses", "Sentence Structure". */
    category?: string
    file: string
}

export interface GrammarManifest {
    version: number
    topics: GrammarTopicManifest[]
}

export interface GrammarExample {
    english: string
    persian?: string
    /** Optional note on what the example demonstrates. */
    note?: string
}

export type GrammarTransferMode = 'speaking' | 'writing' | 'conversation'

export interface GrammarPattern {
    id: string
    structure: string
    situation: string
    situationPersian?: string
    meaning: string
    meaningPersian?: string
    compareWith?: { pattern: string; difference: string; differencePersian?: string }
}

export interface GrammarTransferTask {
    id: string
    mode: GrammarTransferMode
    situation: string
    situationPersian?: string
    prompt: string
    promptPersian?: string
    targetPatternId: string
    targetExpressions?: string[]
}

export interface GrammarTopic {
    id: string
    title: string
    /** Short practical explanation — not a theory chapter. */
    explanation: string
    explanationPersian?: string
    examples: GrammarExample[]
    /** Practical teaching contract. Older content may omit this and uses a safe fallback. */
    pattern?: GrammarPattern
    transfers?: GrammarTransferTask[]
    exercises: Exercise[]
}
