import { getMeanings } from './vocabularyMeanings'

import type { LabExpression, LabModuleManifest } from '../types/engineeringLab'
import type { Word } from '../types/vocabulary'

/**
 * Resolves the Persian meanings shown for a Lab expression. Nothing is invented:
 * - library: every authored sense of the vocabulary word, via getMeanings (never copied into Lab content);
 * - authored: only when marked reviewed (or when the learner opted into the unreviewed preview).
 * Anything else resolves to `unavailable` so the UI can say so instead of guessing.
 */

export type ResolvedMeanings =
    | { status: 'ok'; source: 'library' | 'authored'; meanings: string[]; unreviewed: boolean }
    | { status: 'unavailable'; reason: 'unreviewed' | 'not-in-library' | 'missing' }

export type LibraryLookup = (word: string) => Promise<Word | null>

export async function resolveExpressionMeanings(
    expression: LabExpression,
    options: { allowUnreviewed?: boolean; lookup?: LibraryLookup } = {},
): Promise<ResolvedMeanings> {
    if (expression.meaningSource === 'library') {
        const word = expression.libraryWord && options.lookup ? await options.lookup(expression.libraryWord) : null

        if (!word) return { status: 'unavailable', reason: 'not-in-library' }

        const meanings = getMeanings(word).map(entry => entry.text)

        return meanings.length ? { status: 'ok', source: 'library', meanings, unreviewed: false } : { status: 'unavailable', reason: 'missing' }
    }

    const authored = (expression.meanings ?? []).map(meaning => meaning.trim()).filter(Boolean)

    if (!authored.length) return { status: 'unavailable', reason: 'missing' }
    if (!expression.reviewed && !options.allowUnreviewed) return { status: 'unavailable', reason: 'unreviewed' }

    return { status: 'ok', source: 'authored', meanings: authored, unreviewed: !expression.reviewed }
}

const PREVIEW_KEY = 'english-upgrade-lab-preview'

/** Dev/QA switch: shows planned modules and unreviewed glosses (always labelled in the UI). Off for learners. */
export function isLabPreviewEnabled(): boolean {
    try {
        return localStorage.getItem(PREVIEW_KEY) === '1'
    } catch {
        return false
    }
}

export function setLabPreviewEnabled(value: boolean): void {
    try {
        if (value) localStorage.setItem(PREVIEW_KEY, '1')
        else localStorage.removeItem(PREVIEW_KEY)
    } catch { /* storage may be disabled */ }
}

export function visibleModules(modules: readonly LabModuleManifest[], preview: boolean): LabModuleManifest[] {
    return modules.filter(module => !!module.file && (module.status === 'live' || preview))
}
