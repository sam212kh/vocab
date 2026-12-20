import { readFileSync, readdirSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { describe, expect, it } from 'vitest'

import { patternMatches, selectTransferTask } from '../src/services/transfer'

import type { TransferManifest } from '../src/types/transfer'

const dataDir = resolve(dirname(fileURLToPath(import.meta.url)), '../public/data')
const manifest = JSON.parse(readFileSync(join(dataDir, 'transfer/patterns.json'), 'utf-8')) as TransferManifest

function collectEnglish(value: unknown, out: string[] = []): string[] {
    if (Array.isArray(value)) value.forEach(item => collectEnglish(item, out))
    else if (value && typeof value === 'object') {
        for (const [key, inner] of Object.entries(value)) {
            if (key === 'english' && typeof inner === 'string') out.push(inner)
            else collectEnglish(inner, out)
        }
    }

    return out
}

describe('transfer pattern content', () => {
    it('is well-formed: unique ids, three levels, bilingual prompts, examples', () => {
        expect(manifest.patterns.length).toBeGreaterThanOrEqual(5)
        expect(new Set(manifest.patterns.map(p => p.id)).size).toBe(manifest.patterns.length)

        for (const pattern of manifest.patterns) {
            expect(pattern.contexts.length, pattern.id).toBeGreaterThanOrEqual(5)
            expect(new Set(pattern.contexts.map(c => c.id)).size).toBe(pattern.contexts.length)
            expect([...new Set(pattern.contexts.map(c => c.level))].sort()).toEqual([1, 2, 3])
            expect(pattern.titlePersian).toMatch(/[؀-ۿ]/)

            for (const context of pattern.contexts) {
                expect(context.situationPersian, context.id).toMatch(/[؀-ۿ]/)
                expect(context.goalPersian, context.id).toMatch(/[؀-ۿ]/)
                expect(context.references.length, context.id).toBeGreaterThanOrEqual(1)
                expect(context.targetPhrases.length, context.id).toBeGreaterThanOrEqual(1)
            }
        }
    })

    it('tasks are situations and goals, never a sentence with the pattern already written (no word-replacement drills)', () => {
        for (const pattern of manifest.patterns) {
            for (const context of pattern.contexts) {
                const prompt = `${context.situation} ${context.goal}`

                expect(patternMatches(pattern, prompt), `${pattern.id}/${context.id}`).toBe(false)
                expect(prompt).not.toMatch(/_{2,}|\.\.\./)
            }
        }
    })

    it('every reference answer actually uses the pattern it teaches (examples are sound)', () => {
        for (const pattern of manifest.patterns) {
            for (const context of pattern.contexts.filter(c => !c.open)) {
                expect(context.references.some(ref => patternMatches(pattern, ref)), `${pattern.id}/${context.id}`).toBe(true)
            }
        }
    })

    it('contexts progress through new situations: no two contexts of a pattern share a situation', () => {
        for (const pattern of manifest.patterns) expect(new Set(pattern.contexts.map(c => c.situation)).size).toBe(pattern.contexts.length)
    })

    it('every pattern is reachable: at least one expression in the shipped Real-Life/Career content is built on it', () => {
        const english: string[] = []

        const files = [
            ...readdirSync(join(dataDir, 'real-life')).filter(name => name.endsWith('.json') && name !== 'manifest.json').map(name => `real-life/${name}`),
            'career/workplace.json', 'career/general.json', 'career/behavioral.json', 'career/salary.json', 'career/remote.json',
        ]

        for (const file of files) {
            try {
                collectEnglish(JSON.parse(readFileSync(join(dataDir, file), 'utf-8')), english)
            } catch { /* optional file */ }
        }

        for (const pattern of manifest.patterns) {
            expect(english.some(text => patternMatches(pattern, text)), `no learned expression anchors "${pattern.id}"`).toBe(true)
        }
    })

    describe('prerequisites: a transfer task never tests an expression the learner has not acquired', () => {
        const taught: string[] = []

        for (const name of readdirSync(join(dataDir, 'real-life')).filter(file => file.endsWith('.json') && file !== 'manifest.json'))
            collectEnglish(JSON.parse(readFileSync(join(dataDir, 'real-life', name), 'utf-8')), taught)

        it.each(manifest.patterns.map(pattern => [pattern.id, pattern] as const))('%s', (_id, pattern) => {
            const anchors = taught.filter(text => patternMatches(pattern, text))

            expect(anchors.length).toBeGreaterThanOrEqual(1)

            const learned = (stage: 'exposed' | 'recognized' | 'recalled') => [{ key: `lex:${anchors[0].toLowerCase()}`, text: anchors[0], stage }]
            const select = (stage: 'exposed' | 'recognized' | 'recalled') => selectTransferTask({ patterns: [pattern], learned: learned(stage), history: [], now: Date.now() })

            expect(select('exposed')).toEqual({ task: null, reason: 'no-acquired-expression' })
            expect(select('recognized')).toEqual({ task: null, reason: 'no-acquired-expression' })

            const { task } = select('recalled')

            expect(task?.patternId).toBe(pattern.id)
            expect(task?.anchorExpression).toBe(anchors[0])
            expect(task?.learn?.frame).toBe(pattern.frame)
        })

        it('a learner who knows an expression from a DIFFERENT pattern gets nothing for this one', () => {
            const [first, second] = manifest.patterns
            const anchor = taught.find(text => patternMatches(second, text) && !patternMatches(first, text))!
            const { task } = selectTransferTask({ patterns: [first], learned: [{ key: `lex:${anchor.toLowerCase()}`, text: anchor, stage: 'recalled' }], history: [], now: Date.now() })

            expect(task).toBeNull()
        })
    })
})
