import { ref } from 'vue'
import { defineStore } from 'pinia'

import { createVersionedRepository } from '../persistence/versionedStorage'

import type { LabAnswerEvaluation } from '../services/aiClient'
import type { LabAnswerSubmission } from '../types/engineeringLab'
import type { EvidenceAssistance } from '../types/evidence'

const STORAGE_KEY = 'english-upgrade-lab-answer-history'
const STORAGE_VERSION = 1

const repository = createVersionedRepository<LabAnswerSubmission[]>({
    key: STORAGE_KEY,
    version: STORAGE_VERSION,
    defaultValue: () => [],
    migrate: migrateStored,
})

export const useLabAnswerHistoryStore = defineStore('labAnswerHistory', () => {
    const { value: initial } = repository.load()

    const submissions = ref<LabAnswerSubmission[]>(initial)

    function addSubmission(
        taskKey: string,
        text: string,
        assistance: EvidenceAssistance | null,
        independent: boolean
    ): LabAnswerSubmission {
        const submission: LabAnswerSubmission = {
            id: `${taskKey}-${Date.now()}`,
            taskKey,
            text,
            submittedAt: Date.now(),
            assistance,
            independent,
            evaluations: [],
        }

        submissions.value.push(submission)
        save()

        return submission
    }

    /** Appends — previous evaluations of the same submission are kept. */
    function addEvaluation(submissionId: string, evaluation: LabAnswerEvaluation) {
        const submission = submissions.value.find(item => item.id === submissionId)

        if (!submission) return

        submission.evaluations.push(evaluation)
        save()
    }

    function getSubmissionsForTask(taskKey: string): LabAnswerSubmission[] {
        return submissions.value
            .filter(item => item.taskKey === taskKey)
            .sort((a, b) => b.submittedAt - a.submittedAt)
    }

    /** Every submission across every task, newest first. Read-only visibility — never feeds a scored aggregate, since each one is already counted once in the evidence ledger as its own concept/objective entry. */
    function allSubmissions(): LabAnswerSubmission[] {
        return [...submissions.value].sort((a, b) => b.submittedAt - a.submittedAt)
    }

    function clear() {
        submissions.value = []
        save()
    }

    function save() {
        repository.save(submissions.value)
    }

    return {
        submissions,
        addSubmission,
        addEvaluation,
        getSubmissionsForTask,
        allSubmissions,
        clear,
    }
})

function migrateStored(raw: unknown, _storedVersion: number | null): LabAnswerSubmission[] {
    if (!Array.isArray(raw)) {
        return []
    }

    return raw
        .filter(
            (item): item is Record<string, unknown> =>
                !!item &&
                typeof item === 'object' &&
                typeof (item as Record<string, unknown>).id === 'string' &&
                typeof (item as Record<string, unknown>).taskKey === 'string' &&
                typeof (item as Record<string, unknown>).text === 'string'
        )
        .map(item => ({
            id: String(item.id),
            taskKey: String(item.taskKey),
            text: String(item.text),
            submittedAt:
                typeof item.submittedAt === 'number' && Number.isFinite(item.submittedAt)
                    ? item.submittedAt
                    : Date.now(),
            assistance: item.assistance === 'hint' || item.assistance === 'model' ? item.assistance : null,
            independent: item.independent === true,
            evaluations: Array.isArray(item.evaluations)
                ? (item.evaluations as LabAnswerEvaluation[])
                : [],
        }))
}
