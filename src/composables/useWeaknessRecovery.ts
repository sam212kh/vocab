import { computed } from 'vue'

import { summarizeItem } from '../services/evidenceEngine'
import { lexKey } from '../services/evidenceBridge'
import { deriveRecoveryQueue } from '../services/weaknessRecovery'
import type { RecoveryQueue, WeaknessItem } from '../services/weaknessRecovery'
import { useLearningEvidenceStore } from '../stores/learningEvidence'
import { useWordProgressStore } from '../stores/wordProgress'
import type { SkillName } from '../types/skillProfile'

/**
 * Reactive unified weakness-recovery queue. It snapshots the existing
 * evidence ledger and the existing SRS due set and feeds the pure
 * deriveRecoveryQueue projection — no new store, no second SRS. Any activity
 * that records evidence (Practice, /session, Daily Journey, reading,
 * listening, writing, speaking) flows into this the moment it writes.
 */
export function useWeaknessRecovery(options: { windowMs?: number } = {}) {
    const ledger = useLearningEvidenceStore()
    const wordProgress = useWordProgressStore()

    const queue = computed<RecoveryQueue>(() => {
        const now = Date.now()
        const summaries = Object.values(ledger.items).map(item => summarizeItem(item, now))
        const dueKeys = new Set(wordProgress.getDueWords().map(due => lexKey(due.wordId)))
        return deriveRecoveryQueue({ summaries, dueKeys, now, windowMs: options.windowMs })
    })

    const active = computed<WeaknessItem[]>(() => queue.value.active)

    function activeForSkill(skill: SkillName): WeaknessItem[] {
        return active.value.filter(item => item.skill === skill)
    }

    return { queue, active, activeForSkill }
}
