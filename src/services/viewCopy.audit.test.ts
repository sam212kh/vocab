import { describe, expect, it } from 'vitest'
import { parse as parseSfc } from 'vue/compiler-sfc'

import { translateText } from './locale'

/*
 * Static template text is UI chrome by construction: dynamic content
 * (lesson titles, vocabulary, learner answers) always arrives through
 * interpolations, while hardcoded English interface copy is written
 * directly into templates. Every static text node and static
 * placeholder / aria-label / title must therefore resolve to a Persian
 * value through translateText() — via the message catalog or
 * viewCopy.ts — or the page shows English in Farsi mode.
 */

const viewSources = import.meta.glob('../views/*.vue', { query: '?raw', import: 'default', eager: true }) as Record<string, string>

const ALLOWED_ENGLISH = new Set([
    'STAR',
    'CEFR',
    'SERP',
    'npm run start:ai',
    /* Language options are shown in their own name (native-name convention): فارسی / English. */
    'English',
])

function needsPersian(text: string): boolean {
    const trimmed = text.trim()
    if (!trimmed) return false
    if (ALLOWED_ENGLISH.has(trimmed)) return false
    /* Already bilingual or Persian copy — nothing to translate. */
    if (/[\u0600-\u06FF]/.test(trimmed)) return false
    return /[A-Za-z]{4,}/.test(trimmed)
}

type Missing = { file: string; text: string; attribute?: string }

function collectStatic(node: any, attribute: string | undefined, missing: Missing[], file: string): void {
    if (!node || typeof node !== 'object') return

    if (node.type === 2 /* TEXT */) {
        if (needsPersian(node.content) && translateText(node.content.trim(), 'fa') === node.content.trim()) {
            missing.push({ file, text: node.content.trim(), attribute })
        }
        return
    }

    if (node.type === 1 /* ELEMENT */) {
        for (const prop of node.props ?? []) {
            if (prop.type === 6 /* ATTRIBUTE */ && ['placeholder', 'aria-label', 'title'].includes(prop.name)) {
                const value = prop.value?.content ?? ''
                if (needsPersian(value) && translateText(value.trim(), 'fa') === value.trim()) {
                    missing.push({ file, text: value.trim(), attribute: prop.name })
                }
            }
        }
    }

    for (const child of node.children ?? []) collectStatic(child, attribute, missing, file)
}

function auditView(file: string, source: string): Missing[] {
    const { descriptor } = parseSfc(source, { filename: file })
    const templateAst = descriptor.template?.ast
    const missing: Missing[] = []
    if (templateAst) collectStatic(templateAst, undefined, missing, file)
    return missing
}

describe('Persian coverage of static view copy', () => {
    it('resolves every static template string to a Persian value', () => {
        const missing = Object.entries(viewSources)
            .map(([path, source]) => auditView(path.split('/').pop() ?? path, source))
            .flat()

        const grouped = new Map<string, string[]>()
        for (const { file, text, attribute } of missing) {
            const label = attribute ? `[${attribute}] ${text}` : text
            grouped.set(file, [...(grouped.get(file) ?? []), label])
        }

        const report = [...grouped.entries()]
            .map(([file, texts]) => `${file}\n  - ${texts.join('\n  - ')}`)
            .join('\n')

        expect(report, `Untranslated static English copy:\n${report}`).toBe('')
    })
})
