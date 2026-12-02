import type { ExerciseResult, GrammarErrorTag } from '../types/exercise'

export interface GrammarErrorObservation {
    topicId: string
    exerciseId: string
    tags: GrammarErrorTag[]
    at: number
}

export interface GrammarErrorRecommendation {
    tag: GrammarErrorTag
    count: number
    topicIds: string[]
    reason: string
}

const REASONS: Record<GrammarErrorTag, string> = {
    tense: 'Choose the tense from the time and situation before forming the sentence.',
    auxiliary: 'Check whether do, does, did, have, or be carries the tense or question.',
    wordOrder: 'Build the sentence in blocks: question word, auxiliary, subject, then main verb.',
    agreement: 'Match the verb with the subject, especially he, she, and it.',
    article: 'Ask whether the noun is new, specific, unique, or general.',
    preposition: 'Learn the whole time/place phrase, not the preposition alone.',
    gerundInfinitive: 'Notice which verbs are followed by -ing and which take to + verb.',
    conditional: 'Separate the if-clause time/likelihood from the result clause.',
    passive: 'Use be + past participle when the action matters more than the agent.',
    other: 'Compare your sentence with the pattern and try it in a new situation.',
}

export function classifyGrammarErrors(result: Pick<ExerciseResult, 'correct' | 'errorFeedback'>, tags: GrammarErrorTag[] = []): GrammarErrorTag[] {
    if (result.correct) return []
    return tags.length ? [...new Set(tags)] : ['other']
}

export function recurringGrammarErrors(observations: GrammarErrorObservation[], minimum = 2): GrammarErrorRecommendation[] {
    const byTag = new Map<GrammarErrorTag, GrammarErrorObservation[]>()
    for (const observation of observations) {
        for (const tag of observation.tags) byTag.set(tag, [...(byTag.get(tag) ?? []), observation])
    }
    return [...byTag.entries()]
        .filter(([, items]) => items.length >= minimum)
        .sort((a, b) => b[1].length - a[1].length)
        .map(([tag, items]) => ({ tag, count: items.length, topicIds: [...new Set(items.map(item => item.topicId))], reason: REASONS[tag] }))
}
