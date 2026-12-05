import { computed } from 'vue'

import { analyzeSkillGaps } from '../services/skillGap'
import { deriveCurrentSkillLevels } from '../services/currentSkillLevel'
import { useLearningEvidenceStore } from '../stores/learningEvidence'
import { usePerformanceStore } from '../stores/performance'
import { useSkillProfileStore } from '../stores/skillProfile'
import { SKILL_NAMES } from '../types/skillProfile'
import type { CefrLevel } from '../types/cefr'
import type { ObservedSkillEstimate, SkillName } from '../types/skillProfile'

/**
 * Reactive bridge from the evidence ledger to the evidence-derived current
 * skill levels. The heavy lifting is the pure projection
 * (services/currentSkillLevel.ts); this only snapshots the stores and feeds
 * it, and offers `persist()` so a screen can write the result back into the
 * skill profile's `observed` field. No duplicate evidence/SRS/profile store is
 * introduced — it reads the existing ones.
 */
export function useCurrentSkillLevels() {
    const evidence = useLearningEvidenceStore()
    const performance = usePerformanceStore()
    const skillProfile = useSkillProfileStore()

    const levels = computed<Record<SkillName, ObservedSkillEstimate>>(() => {
        const now = Date.now()
        const gaps = analyzeSkillGaps({ now, items: Object.values(evidence.items), events: performance.events })
        const assessed: Partial<Record<SkillName, CefrLevel | null>> = {}
        for (const skill of SKILL_NAMES) assessed[skill] = skillProfile.profile.skills[skill].assessed?.level ?? null
        return deriveCurrentSkillLevels({ gaps, assessed, now })
    })

    function persist() {
        skillProfile.applyObservedLevels(levels.value)
    }

    return { levels, persist }
}
