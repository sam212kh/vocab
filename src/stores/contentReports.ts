import { ref } from 'vue'
import { defineStore } from 'pinia'

import { createVersionedRepository } from '../persistence/versionedStorage'
import { useToastStore } from './toast'

import type { ContentReport, ContentReportCategory } from '../types/report'

const STORAGE_KEY = 'english-upgrade-content-reports'

const STORAGE_VERSION = 1

const MAX_REPORTS = 200

/** Reporting the same content item with the same category again inside this window is treated as a duplicate, not a new report. */
const DUPLICATE_WINDOW_MS = 24 * 60 * 60 * 1000

const repository = createVersionedRepository<ContentReport[]>({
    key: STORAGE_KEY,
    version: STORAGE_VERSION,
    defaultValue: () => [],
    migrate: migrateStored,
})

export interface SubmitReportInput {
    category: ContentReportCategory
    description: string
    route: string
    contentId: string
    contentLabel: string
    contentContext: string
}

export const useContentReportsStore = defineStore('contentReports', () => {
    const { value: initial } = repository.load()

    const reports = ref<ContentReport[]>(initial)

    let sequence = 0

    /** Returns 'duplicate' without storing anything new if this exact item/category was already reported recently. */
    function submit(input: SubmitReportInput): 'submitted' | 'duplicate' {
        const now = Date.now()

        const isDuplicate = reports.value.some(
            item =>
                item.contentId === input.contentId &&
                item.category === input.category &&
                now - item.createdAt < DUPLICATE_WINDOW_MS
        )

        if (isDuplicate) {
            useToastStore().push('این مورد پیش‌تر گزارش شده است.', 'info')
            return 'duplicate'
        }

        reports.value.push({
            id: `report-${now}-${sequence++}`,
            createdAt: now,
            category: input.category,
            description: input.description.trim().slice(0, 1000),
            route: input.route,
            contentId: input.contentId,
            contentLabel: input.contentLabel,
            contentContext: input.contentContext,
        })

        if (reports.value.length > MAX_REPORTS) {
            reports.value = reports.value.slice(-MAX_REPORTS)
        }

        save()
        useToastStore().push('گزارش شما ثبت شد. سپاس از کمک شما.', 'success')
        return 'submitted'
    }

    function clear() {
        reports.value = []
        save()
    }

    function save() {
        repository.save(reports.value)
    }

    return {
        reports,
        submit,
        clear,
    }
})

function migrateStored(raw: unknown, _storedVersion: number | null): ContentReport[] {
    if (!Array.isArray(raw)) {
        return []
    }

    return raw.filter(
        (item): item is ContentReport =>
            !!item &&
            typeof item === 'object' &&
            typeof (item as ContentReport).id === 'string' &&
            typeof (item as ContentReport).category === 'string' &&
            typeof (item as ContentReport).contentId === 'string'
    )
}
