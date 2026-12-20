import { ref } from 'vue'
import { defineStore } from 'pinia'

import { createVersionedRepository } from '../persistence/versionedStorage'

/**
 * Minimal, reusable passage/activity-level completion tracking for content
 * that has no completion signal of its own yet (Reading, Listening — Stage 9
 * Final §7). Deliberately generic: any future per-item activity track can
 * reuse this instead of inventing another store.
 *
 * Status only ever advances (opened → attempted → completed), never
 * regresses, and 'completed' is only ever reached by an explicit
 * markCompleted() call from the activity actually finishing — never implied
 * by merely opening it.
 */
export type ContentActivityType = 'reading' | 'listening'
export type ContentProgressStatus = 'opened' | 'attempted' | 'completed'

export interface ContentProgressRecord {
    activityType: ContentActivityType
    contentId: string
    status: ContentProgressStatus
    openedAt: number
    attemptedAt: number | null
    completedAt: number | null
}

const STORAGE_KEY = 'english-upgrade-content-progress'
const STORAGE_VERSION = 1

const RANK: Record<ContentProgressStatus, number> = { opened: 0, attempted: 1, completed: 2 }

function recordKey(activityType: ContentActivityType, contentId: string): string {
    return `${activityType}:${contentId}`
}

const repository = createVersionedRepository<Record<string, ContentProgressRecord>>({
    key: STORAGE_KEY,
    version: STORAGE_VERSION,
    defaultValue: () => ({}),
    migrate: migrateStored,
})

export const useContentProgressStore = defineStore('contentProgress', () => {
    const { value: initial } = repository.load()
    const records = ref<Record<string, ContentProgressRecord>>(initial)

    function upgrade(activityType: ContentActivityType, contentId: string, status: ContentProgressStatus) {
        const key = recordKey(activityType, contentId)
        const now = Date.now()
        const existing = records.value[key]

        if (existing && RANK[existing.status] >= RANK[status]) {
            /* Already at or past this status — only fill in a missing timestamp, never downgrade. */
            if (status === 'attempted' && existing.attemptedAt === null) existing.attemptedAt = now
            if (status === 'completed' && existing.completedAt === null) existing.completedAt = now
            save()
            return
        }

        records.value[key] = {
            activityType,
            contentId,
            status,
            openedAt: existing?.openedAt ?? now,
            attemptedAt: existing?.attemptedAt ?? (status !== 'opened' ? now : null),
            completedAt: existing?.completedAt ?? (status === 'completed' ? now : null),
        }
        save()
    }

    function markOpened(activityType: ContentActivityType, contentId: string) {
        upgrade(activityType, contentId, 'opened')
    }

    function markAttempted(activityType: ContentActivityType, contentId: string) {
        upgrade(activityType, contentId, 'attempted')
    }

    function markCompleted(activityType: ContentActivityType, contentId: string) {
        upgrade(activityType, contentId, 'completed')
    }

    function statusFor(activityType: ContentActivityType, contentId: string): ContentProgressStatus | null {
        return records.value[recordKey(activityType, contentId)]?.status ?? null
    }

    function completedIds(activityType: ContentActivityType): string[] {
        return Object.values(records.value)
            .filter(record => record.activityType === activityType && record.status === 'completed')
            .map(record => record.contentId)
    }

    function clear() {
        records.value = {}
        save()
    }

    function save() {
        repository.save(records.value)
    }

    return { records, markOpened, markAttempted, markCompleted, statusFor, completedIds, clear }
})

function migrateStored(raw: unknown): Record<string, ContentProgressRecord> {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {}

    const out: Record<string, ContentProgressRecord> = {}

    for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
        if (!value || typeof value !== 'object') continue

        const item = value as Partial<ContentProgressRecord>

        if (item.activityType !== 'reading' && item.activityType !== 'listening') continue
        if (typeof item.contentId !== 'string') continue
        if (item.status !== 'opened' && item.status !== 'attempted' && item.status !== 'completed') continue
        if (typeof item.openedAt !== 'number') continue

        out[key] = {
            activityType: item.activityType,
            contentId: item.contentId,
            status: item.status,
            openedAt: item.openedAt,
            attemptedAt: typeof item.attemptedAt === 'number' ? item.attemptedAt : null,
            completedAt: typeof item.completedAt === 'number' ? item.completedAt : null,
        }
    }

    return out
}
