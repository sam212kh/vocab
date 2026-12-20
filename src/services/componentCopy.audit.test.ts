import { describe, expect, it } from 'vitest'
import { parse as parseSfc } from 'vue/compiler-sfc'

import { translateText } from './locale'

/*
 * Same check as viewCopy.audit.test.ts, scoped to an explicit allowlist of
 * shared components instead of every file under src/views/*.vue. The view
 * audit never looks inside src/components/**, so a shared component (used
 * by several views) could carry hardcoded English with no automated gate
 * at all — this is how CoachView's and the Report-a-Mistake surfaces'
 * copy stayed uncovered through Stage 7.
 *
 * This list is deliberately NOT src/components/**: the legacy component
 * backlog under this directory has its own, much larger set of violations
 * that a blanket glob would surface all at once with no scoped owner.
 * Add a component here only once it has actually been reviewed for
 * Persian coverage; widening the glob is a separate, dedicated pass.
 */
const COVERED_COMPONENTS = [
    '../components/conversation/MessageBubble.vue',
    '../components/lab/LabAnswerFeedback.vue',
    '../components/report/ReportMistakeButton.vue',
    '../components/practice/AnswerFeedback.vue',
    '../components/writing/WritingFeedback.vue',
]

const componentSources = import.meta.glob('../components/**/*.vue', { query: '?raw', import: 'default', eager: true }) as Record<string, string>

const ALLOWED_ENGLISH = new Set([
    'English',
])

function needsPersian(text: string): boolean {
    const trimmed = text.trim()
    if (!trimmed) return false
    if (ALLOWED_ENGLISH.has(trimmed)) return false
    if (/[؀-ۿ]/.test(trimmed)) return false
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

function auditComponent(file: string, source: string): Missing[] {
    const { descriptor } = parseSfc(source, { filename: file })
    const templateAst = descriptor.template?.ast
    const missing: Missing[] = []
    if (templateAst) collectStatic(templateAst, undefined, missing, file)
    return missing
}

describe('Persian coverage of covered shared components', () => {
    it('resolves every static template string to a Persian value, for the explicitly covered component list', () => {
        const missing = COVERED_COMPONENTS
            .map(path => {
                const source = componentSources[path]
                if (!source) throw new Error(`Covered component not found by the glob: ${path}`)
                return auditComponent(path.split('/').pop() ?? path, source)
            })
            .flat()

        const grouped = new Map<string, string[]>()
        for (const { file, text, attribute } of missing) {
            const label = attribute ? `[${attribute}] ${text}` : text
            grouped.set(file, [...(grouped.get(file) ?? []), label])
        }

        const report = [...grouped.entries()]
            .map(([file, texts]) => `${file}\n  - ${texts.join('\n  - ')}`)
            .join('\n')

        expect(report, `Untranslated static English copy in covered components:\n${report}`).toBe('')
    })

    it('covers every component file actually listed (fails loudly if one is renamed/removed)', () => {
        for (const path of COVERED_COMPONENTS) {
            expect(componentSources[path], `expected glob to find ${path}`).toBeDefined()
        }
    })
})
