/*
 * Mandatory-placement route guard, split out of router/index.ts so it can be
 * unit-tested without a DOM (createWebHistory needs `window`, which the
 * vitest `node` environment doesn't provide).
 */

/** Routes a learner without a valid placement result may not enter. */
export const PLACEMENT_GATED = new Set(['dashboard', 'learning-path', 'daily-journey', 'practice', 'meaning-recall', 'lesson', 'courses', 'lessons', 'grammar', 'reading', 'listening', 'writing', 'speaking-practice', 'guided-speaking', 'review', 'session', 'hard-words', 'listen-repeat', 'progress', 'skills', 'learning-history'])

export async function hasValidPlacement(): Promise<boolean> {
    const { useSkillProfileStore } = await import('../stores/skillProfile')
    const profile = useSkillProfileStore().profile
    return Boolean(
        profile.assessedOverall &&
        profile.assessedOverall.level &&
        profile.assessedOverall.status !== 'not_assessed'
    )
}
