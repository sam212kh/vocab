import { ref } from 'vue'
import { defineStore } from 'pinia'

import { createVersionedRepository } from '../persistence/versionedStorage'

import type { SelfAssessment } from '../services/memoryTechniques'

const STORAGE_KEY = 'english-upgrade-memory-lab-history'

const STORAGE_VERSION = 1

const MAX_ASSESSMENTS = 2000
const MAX_EXPERIMENTS = 300

/**
 * The learner's own subjective read on one word, right after a Memory Lab
 * round. Deliberately NOT part of the learning-evidence ledger
 * (`stores/learningEvidence.ts`) or the SRS (`stores/wordProgress.ts`) —
 * "I remembered it easily" is a feeling, not a graded attempt, and the
 * brief is explicit that actual exercise evidence must stay separate from
 * self-report. This store never feeds mastery/SRS scheduling.
 */
export interface WordSelfAssessmentEntry {
    word: string
    assessment: SelfAssessment
    at: number
}

/**
 * One learner-recorded observation about an Experimental Sound Lab
 * session. Entirely free-text/subjective by design (brief §5: "do not
 * automatically label any frequency as effective") — never read by any
 * scoring, SRS, or recommendation code.
 */
export interface SoundLabExperimentEntry {
    frequencyHz: number
    /** Absent on entries recorded before tone types existed — treat as 'continuous'. */
    toneType?: 'continuous' | 'isochronic' | 'ambient'
    durationSeconds: number
    feltFocused: boolean | null
    wordsRememberedIndependently: number | null
    wouldUseAgain: boolean | null
    at: number
}

export interface MemoryLabHistoryState {
    assessments: WordSelfAssessmentEntry[]
    experiments: SoundLabExperimentEntry[]
}

const repository = createVersionedRepository<MemoryLabHistoryState>({
    key: STORAGE_KEY,
    version: STORAGE_VERSION,
    defaultValue: () => ({ assessments: [], experiments: [] }),
    migrate: migrateStored,
})

export const useMemoryLabHistoryStore = defineStore('memoryLabHistory', () => {
    const { value: initial } = repository.load()

    const assessments = ref<WordSelfAssessmentEntry[]>(initial.assessments)
    const experiments = ref<SoundLabExperimentEntry[]>(initial.experiments)

    function recordAssessment(word: string, assessment: SelfAssessment) {
        assessments.value.push({ word: word.trim().toLowerCase(), assessment, at: Date.now() })

        if (assessments.value.length > MAX_ASSESSMENTS) {
            assessments.value = assessments.value.slice(-MAX_ASSESSMENTS)
        }

        save()
    }

    /** The most recent self-assessment for a word, or null if never assessed — used to pick the next technique (services/memoryTechniques.ts), never to grade anything. */
    function lastAssessmentFor(word: string): SelfAssessment | null {
        const normalized = word.trim().toLowerCase()

        for (let i = assessments.value.length - 1; i >= 0; i--) {
            if (assessments.value[i].word === normalized) return assessments.value[i].assessment
        }

        return null
    }

    function recordExperiment(entry: Omit<SoundLabExperimentEntry, 'at'>) {
        experiments.value.push({ ...entry, at: Date.now() })

        if (experiments.value.length > MAX_EXPERIMENTS) {
            experiments.value = experiments.value.slice(-MAX_EXPERIMENTS)
        }

        save()
    }

    function clear() {
        assessments.value = []
        experiments.value = []
        save()
    }

    function save() {
        repository.save({ assessments: assessments.value, experiments: experiments.value })
    }

    return {
        assessments,
        experiments,
        recordAssessment,
        lastAssessmentFor,
        recordExperiment,
        clear,
    }
})

const VALID_ASSESSMENTS: SelfAssessment[] = ['easy', 'difficult', 'forgot', 'knew-meaning-not-pronunciation', 'knew-but-no-sentence']

function migrateStored(raw: unknown, _storedVersion: number | null): MemoryLabHistoryState {
    const empty: MemoryLabHistoryState = { assessments: [], experiments: [] }

    if (!raw || typeof raw !== 'object') return empty

    const value = raw as Partial<MemoryLabHistoryState>

    const assessments = Array.isArray(value.assessments)
        ? value.assessments.filter(
              (item): item is WordSelfAssessmentEntry =>
                  !!item &&
                  typeof item === 'object' &&
                  typeof (item as WordSelfAssessmentEntry).word === 'string' &&
                  VALID_ASSESSMENTS.includes((item as WordSelfAssessmentEntry).assessment) &&
                  typeof (item as WordSelfAssessmentEntry).at === 'number'
          )
        : []

    const experiments = Array.isArray(value.experiments)
        ? value.experiments.filter(
              (item): item is SoundLabExperimentEntry =>
                  !!item &&
                  typeof item === 'object' &&
                  typeof (item as SoundLabExperimentEntry).frequencyHz === 'number' &&
                  typeof (item as SoundLabExperimentEntry).at === 'number'
          )
        : []

    return { assessments, experiments }
}
