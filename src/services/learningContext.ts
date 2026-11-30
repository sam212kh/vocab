import type { DomainTag } from '../types/vocabulary'
import type { LearningContext } from '../types/skillProfile'

/**
 * Classifies content as 'everyday' or 'professional' from its OWN domain
 * tags — never from the learner's stated goal. Wanting a professional
 * outcome doesn't make generic vocabulary practice "professional"; only
 * content actually about work/business/technical topics does.
 *
 * Mixed tags (e.g. a vocabulary batch tagged both 'general' and
 * 'business') are reported as unknown rather than guessed — the existing
 * manifests tag at course granularity, which is too coarse to split
 * confidently. See docs/SKILL_PROFILE_CONTEXT_MODEL.md.
 */
export function contextFromDomainTags(domainTags: DomainTag[] | undefined): LearningContext | null {
    if (!domainTags?.length) return null

    const everyday = domainTags.some(tag => tag === 'general' || tag === 'travel')
    const professional = domainTags.some(tag => tag === 'business' || tag === 'technical' || tag === 'academic')

    if (everyday && professional) return null
    if (professional) return 'professional'
    if (everyday) return 'everyday'

    return null
}
