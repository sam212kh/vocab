export interface MissingVocabularyRecord {
    surfaceForm: string
    suggestedLemma: string
    sourceFile?: string
    contentType?: string
    exampleSentence?: string
    context?: string
    missingInformation: string
    reviewStatus: 'needs_review'
    firstSeenAt: number
    lastSeenAt: number
}

const STORAGE_KEY = 'english-upgrade-missing-vocabulary'

export function recordMissingVocabulary(input: Omit<MissingVocabularyRecord, 'firstSeenAt' | 'lastSeenAt' | 'reviewStatus'>): void {
    if (typeof localStorage === 'undefined' || !input.surfaceForm.trim()) return
    try {
        const current = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]') as MissingVocabularyRecord[]
        const now = Date.now()
        const key = input.surfaceForm.trim().toLowerCase()
        const existing = current.find(item => item.surfaceForm.toLowerCase() === key)
        if (existing) {
            Object.assign(existing, input, { lastSeenAt: now })
        } else {
            current.push({ ...input, reviewStatus: 'needs_review', firstSeenAt: now, lastSeenAt: now })
        }
        localStorage.setItem(STORAGE_KEY, JSON.stringify(current.slice(-5000)))
    } catch {
        // A storage failure must never block vocabulary lookup or saving Hard Words.
    }
}
