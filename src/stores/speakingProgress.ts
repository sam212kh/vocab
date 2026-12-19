import { computed, ref } from 'vue'
import { defineStore } from 'pinia'

import { createVersionedRepository } from '../persistence/versionedStorage'

/**
 * Per-topic progress for Guided Speaking (listen → repeat → feedback).
 * Mirrors realLifeProgress.ts's shape. This is view-level "have I done this
 * topic" tracking, never the evidence ledger — reading/repeating a model
 * sentence aloud is voice/fluency practice, which evidenceBridge.ts already
 * excludes from recall/production evidence by design.
 */

export interface SpeakingTopicProgress {
    topicId: string
    stepsCompleted: number
    lastVisitedAt: number
    completedAt: number | null
}

const STORAGE_KEY = 'english-upgrade-speaking-progress'

const STORAGE_VERSION = 1

const repository = createVersionedRepository<SpeakingTopicProgress[]>({
    key: STORAGE_KEY,
    version: STORAGE_VERSION,
    defaultValue: () => [],
    migrate: migrateStored,
})

export const useSpeakingProgressStore = defineStore('speakingProgress', () => {
    const { value: initial } = repository.load()

    const progress = ref<SpeakingTopicProgress[]>(initial)

    function forTopic(topicId: string): SpeakingTopicProgress | undefined {
        return progress.value.find(item => item.topicId === topicId)
    }

    function stepsDone(topicId: string): number {
        return forTopic(topicId)?.stepsCompleted ?? 0
    }

    function touch(topicId: string) {
        let entry = forTopic(topicId)

        if (!entry) {
            entry = { topicId, stepsCompleted: 0, lastVisitedAt: Date.now(), completedAt: null }
            progress.value.push(entry)
        } else {
            entry.lastVisitedAt = Date.now()
        }

        save()
    }

    /** `stepsCompleted` is a high-water mark (retrying an earlier step never regresses it). */
    function recordProgress(topicId: string, stepsCompleted: number, totalSteps: number) {
        let entry = forTopic(topicId)

        if (!entry) {
            entry = { topicId, stepsCompleted: 0, lastVisitedAt: Date.now(), completedAt: null }
            progress.value.push(entry)
        }

        entry.stepsCompleted = Math.max(entry.stepsCompleted, stepsCompleted)
        entry.lastVisitedAt = Date.now()

        if (entry.stepsCompleted >= totalSteps && !entry.completedAt) {
            entry.completedAt = Date.now()
        }

        save()
    }

    const completedCount = computed(
        () => progress.value.filter(item => item.completedAt !== null).length
    )

    function clear() {
        progress.value = []
        save()
    }

    function save() {
        repository.save(progress.value)
    }

    return {
        progress,
        completedCount,
        forTopic,
        stepsDone,
        touch,
        recordProgress,
        clear,
    }
})

function migrateStored(raw: unknown, _storedVersion: number | null): SpeakingTopicProgress[] {
    if (!Array.isArray(raw)) {
        return []
    }

    return raw.filter(
        (item): item is SpeakingTopicProgress =>
            !!item &&
            typeof item === 'object' &&
            typeof (item as SpeakingTopicProgress).topicId === 'string' &&
            typeof (item as SpeakingTopicProgress).stepsCompleted === 'number'
    )
}
