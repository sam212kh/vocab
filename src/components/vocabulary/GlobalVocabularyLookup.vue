<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'

import WordMeaningsBlock from '../learn/WordMeaningsBlock.vue'
import HardWordButton from './HardWordButton.vue'
import SpeechButton from '../ui/SpeechButton.vue'
import { loadManifest } from '../../services/vocabulary'
import { resolveFullHardWords } from '../../services/hardWordsLookup'
import { resolveVocabularyWord } from '../../services/vocabularyResolver'
import { lookupActiveGlossary } from '../../services/activeGlossary'
import { lookupLocalDictionary, warmLocalDictionary } from '../../services/localDictionary'
import { recordMissingVocabulary } from '../../services/missingVocabulary'
import { requestAssist, requestContextualMeaning } from '../../services/conversationService'
import { useLocale } from '../../services/locale'

import type { Word } from '../../types/vocabulary'

const { t } = useLocale()

const open = ref(false)
const loading = ref(false)
const selected = ref('')
const word = ref<Word | null>(null)
const baseForm = ref('')
const contextualMeaning = ref('')
const context = ref('')
const position = ref({ top: 0, left: 0 })
const popupRef = ref<HTMLElement | null>(null)
const anchorRect = ref({ top: 0, bottom: 0, left: 0 })
let lookupSequence = 0

/* Popup height is unknown until it renders (loading vs. resolved content differ a lot in
 * height), and on mobile the visual viewport can be smaller than and offset from the layout
 * viewport (on-screen keyboard, pinch-zoom) while `getBoundingClientRect()` stays layout-viewport-
 * relative. Clamp against the visual viewport's own size and offset, and reposition once the
 * popup's real height is known instead of guessing it up front. */
function clampedPosition(height: number): { top: number; left: number } {
    const viewport = window.visualViewport
    const viewportWidth = viewport?.width ?? window.innerWidth
    const viewportHeight = viewport?.height ?? window.innerHeight
    const offsetLeft = viewport?.offsetLeft ?? 0
    const offsetTop = viewport?.offsetTop ?? 0
    const popupWidth = Math.min(352, viewportWidth - 16)
    const preferredTop = anchorRect.value.bottom + 8
    const fitsBelow = preferredTop + height + 8 <= offsetTop + viewportHeight
    const top = fitsBelow ? preferredTop : Math.max(offsetTop + 8, anchorRect.value.top - height - 8)
    return {
        top: Math.min(top, offsetTop + viewportHeight - height - 8),
        left: Math.min(Math.max(anchorRect.value.left, offsetLeft + 8), offsetLeft + viewportWidth - popupWidth - 8),
    }
}

function reposition() {
    const measuredHeight = popupRef.value?.getBoundingClientRect().height ?? 280
    position.value = clampedPosition(measuredHeight)
}

const aiExplanation = ref('')
const aiExplainLoading = ref(false)
const aiExplainError = ref(false)
/** The word's meaning as actually used in the selected sentence — prioritized over the
 *  standalone dictionary gloss below it, which stays visible either way. */
const contextualAiMeaning = ref('')
const contextualAiLoading = ref(false)
/** Authored (curated corpus) context match wins when both exist — zero-latency and reviewed. */
const activeContextualMeaning = computed(() => contextualMeaning.value || contextualAiMeaning.value)

const cachedLookups = new Map<string, Word | null>()
const aiExplanationCache = new Map<string, string>()
const contextualAiCache = new Map<string, string>()
const sentenceTranslationCache = new Map<string, string>()
const sentenceTranslation = ref('')
const sentenceTranslationLoading = ref(false)
const sentenceTranslationError = ref(false)

/** Best-effort, non-blocking: never delays the popup, and silently keeps the standalone
 *  meaning as the fallback if the AI is unavailable or the sentence doesn't add anything. */
async function fetchContextualMeaning(text: string, sentence: string) {
    const trimmedSentence = sentence.trim()
    if (!trimmedSentence || trimmedSentence.toLowerCase() === text.trim().toLowerCase()) return

    const sequence = lookupSequence
    const key = `${text.toLowerCase()}␟${trimmedSentence}`

    if (contextualAiCache.has(key)) {
        contextualAiMeaning.value = contextualAiCache.get(key) ?? ''
        return
    }

    contextualAiLoading.value = true
    try {
        const reply = await requestContextualMeaning(text, trimmedSentence)
        if (sequence !== lookupSequence) return
        contextualAiCache.set(key, reply)
        contextualAiMeaning.value = reply
    } catch {
        /* The standalone meaning is already shown; a failed refinement just leaves it as is. */
    } finally {
        if (sequence === lookupSequence) contextualAiLoading.value = false
    }
}

/** On-demand, not auto-fetched: the popup already shows the word's contextual meaning
 *  without AI latency — a full sentence translation is extra detail the learner asks for. */
async function translateSentence() {
    const sentence = context.value.trim()
    if (!sentence) return

    const sequence = lookupSequence
    if (sentenceTranslationCache.has(sentence)) {
        sentenceTranslation.value = sentenceTranslationCache.get(sentence) ?? ''
        return
    }

    sentenceTranslationError.value = false
    sentenceTranslationLoading.value = true
    try {
        const reply = await requestAssist('translate', sentence)
        if (sequence !== lookupSequence) return
        sentenceTranslationCache.set(sentence, reply)
        sentenceTranslation.value = reply
    } catch {
        if (sequence === lookupSequence) sentenceTranslationError.value = true
    } finally {
        if (sequence === lookupSequence) sentenceTranslationLoading.value = false
    }
}

async function explainWithAi() {
    const text = selected.value
    const key = text.toLowerCase()
    const sequence = lookupSequence

    if (aiExplanationCache.has(key)) {
        aiExplanation.value = aiExplanationCache.get(key) ?? ''
        return
    }

    aiExplainError.value = false
    aiExplainLoading.value = true
    try {
        const reply = await requestAssist('explain', text)
        if (sequence !== lookupSequence) return
        aiExplanationCache.set(key, reply)
        aiExplanation.value = reply
    } catch {
        if (sequence === lookupSequence) aiExplainError.value = true
    } finally {
        if (sequence === lookupSequence) aiExplainLoading.value = false
    }
}

function cleanSelection(value: string): string {
    return value
        .normalize('NFC')
        .trim()
        .replace(/^[\s"“”‘’.,!?;:()[\]{}]+|[\s"“”‘’.,!?;:()[\]{}]+$/gu, '')
        .replace(/\s+/gu, ' ')
}

/** Built only when the real corpus has no record — the content item's own
 *  authored vocabulary, never a guess, so word-lookup still works without AI. */
function glossaryWord(text: string, meaning: string): Word {
    return {
        courseId: 'active-item', lessonId: 'glossary', word: text, meaning,
        level: 'contextual', pos: '', synonyms: [], examples: [], miniContext: '',
    }
}

/** Built from the offline local dictionary — still not AI, still not a guess. */
function localDictionaryWord(text: string, meanings: string[]): Word {
    return {
        courseId: 'active-item', lessonId: 'local-dictionary', word: text, meaning: meanings.join('؛ '),
        level: 'contextual', pos: '', synonyms: [], examples: [], miniContext: '',
    }
}

function selectionFromEditable(target: Node | null): boolean {
    const element = target instanceof Element ? target : target?.parentElement

    return !!element?.closest('input, textarea, select, [contenteditable="true"]')
}

/** Closest ancestor whose own click does something (choose an answer, follow a link, toggle a control).
 *  A word-lookup selection inside one of these must not let that click go through afterward. */
function clickSuppressingAncestor(target: Node | null): Element | null {
    const element = target instanceof Element ? target : target?.parentElement ?? null

    return element?.closest('button, a, summary, [role="button"], label') ?? null
}

function textBeforeRange(root: Node, range: Range): string {
    const prefix = document.createRange()
    prefix.selectNodeContents(root)
    prefix.setEnd(range.startContainer, range.startOffset)
    return prefix.toString()
}

function sourceContext(range: Range): string {
    const parent = range.commonAncestorContainer instanceof Element
        ? range.commonAncestorContainer
        : range.commonAncestorContainer.parentElement
    const root = parent?.closest('p, li, article, [data-lookup-context]') ?? parent
    const fullText = (root?.textContent ?? selected.value).replace(/\s+/gu, ' ').trim()
    const before = root ? textBeforeRange(root, range).replace(/\s+/gu, ' ') : ''
    const selectedText = cleanSelection(window.getSelection()?.toString() ?? selected.value)
    const selectedIndex = Math.max(0, fullText.toLowerCase().indexOf(selectedText.toLowerCase(), before.length - selectedText.length))
    const sentenceStart = Math.max(0, ...[...fullText.slice(0, selectedIndex).matchAll(/[.!?。！？](?:\s+|$)/gu)].map(match => (match.index ?? 0) + match[0].length))
    const endMatch = /[.!?。！？](?:\s+|$)/gu.exec(fullText.slice(selectedIndex + selectedText.length))
    const sentenceEnd = endMatch ? selectedIndex + selectedText.length + endMatch.index + endMatch[0].length : fullText.length

    return fullText.slice(sentenceStart, sentenceEnd).trim().slice(0, 500)
}

/** The one place that decides "is this a real word selection worth acting on" —
 *  shared by the synchronous click-suppression check and the async lookup itself,
 *  so the two can never disagree about what counts as a valid selection. */
function extractValidSelection(target: EventTarget | null): { text: string; range: Range } | null {
    const browserSelection = window.getSelection()
    if (!browserSelection || browserSelection.rangeCount === 0 || browserSelection.isCollapsed) return null

    const range = browserSelection.getRangeAt(0)
    if (selectionFromEditable(range.commonAncestorContainer) || selectionFromEditable(target as Node | null)) return null

    const text = cleanSelection(browserSelection.toString())
    if (!text || text.length > 80 || !/[A-Za-z]/u.test(text)) return null

    return { text, range }
}

async function inspectSelection(target?: EventTarget | null) {
    const extracted = extractValidSelection(target ?? null)
    if (!extracted) return
    const { text, range } = extracted

    const sequence = ++lookupSequence
    selected.value = text
    context.value = sourceContext(range)
    word.value = null
    baseForm.value = ''
    contextualMeaning.value = ''
    contextualAiMeaning.value = ''
    contextualAiLoading.value = false
    aiExplanation.value = ''
    aiExplainError.value = false
    sentenceTranslation.value = ''
    sentenceTranslationError.value = false
    open.value = true
    loading.value = true

    const rect = range.getBoundingClientRect()
    anchorRect.value = { top: rect.top, bottom: rect.bottom, left: rect.left }
    reposition()
    void nextTick(reposition)

    const key = text.toLowerCase()
    if (cachedLookups.has(key)) {
        const found = cachedLookups.get(key) ?? null
        const resolved = found ? resolveVocabularyWord(text, [found], context.value) : null
        word.value = resolved?.word ?? found
        baseForm.value = resolved?.lemma ?? found?.lemma ?? found?.word ?? ''
        contextualMeaning.value = resolved?.contextualMeaning ?? ''
        if (!word.value) {
            const glossaryMeaning = lookupActiveGlossary(text)
            if (glossaryMeaning) word.value = glossaryWord(text, glossaryMeaning)
        }
        if (!word.value) {
            const dictionaryMeanings = await lookupLocalDictionary(text)
            if (sequence !== lookupSequence) return
            if (dictionaryMeanings) word.value = localDictionaryWord(text, dictionaryMeanings)
        }
        loading.value = false
        if (!word.value) void explainWithAi()
        else if (!contextualMeaning.value) void fetchContextualMeaning(text, context.value)
        return
    }

    try {
        const manifest = await loadManifest()
        const result = await resolveFullHardWords([text], manifest)
        if (sequence !== lookupSequence) return

        const found = result.found[0] ?? null
        const resolved = found ? resolveVocabularyWord(text, [found], context.value) : null
        cachedLookups.set(key, found)
        word.value = resolved?.word ?? found
        baseForm.value = resolved?.lemma ?? found?.lemma ?? found?.word ?? ''
        contextualMeaning.value = resolved?.contextualMeaning ?? ''
        if (!word.value) {
            const glossaryMeaning = lookupActiveGlossary(text)
            if (glossaryMeaning) word.value = glossaryWord(text, glossaryMeaning)
        }
        if (!word.value) {
            const dictionaryMeanings = await lookupLocalDictionary(text)
            if (sequence !== lookupSequence) return
            if (dictionaryMeanings) word.value = localDictionaryWord(text, dictionaryMeanings)
        }
        if (!word.value) {
            recordMissingVocabulary({
                surfaceForm: text,
                suggestedLemma: '',
                exampleSentence: context.value,
                context: context.value,
                missingInformation: 'verified dictionary record and Persian meaning',
            })
            void explainWithAi()
        } else if (!contextualMeaning.value) {
            void fetchContextualMeaning(text, context.value)
        }
    } catch {
        if (sequence === lookupSequence) word.value = null
    } finally {
        if (sequence === lookupSequence) loading.value = false
    }
}

function close() {
    open.value = false
    word.value = null
    baseForm.value = ''
    contextualMeaning.value = ''
    contextualAiMeaning.value = ''
    aiExplanation.value = ''
    aiExplainError.value = false
    sentenceTranslation.value = ''
    sentenceTranslationError.value = false
    selected.value = ''
}

function handleKeydown(event: KeyboardEvent) {
    if (event.key === 'Escape' && open.value) close()
}

function handleViewportChange() {
    if (open.value) close()
}

/* Resolved content is much taller than the loading state; the popup can otherwise end up
 * clipped or overlapping the selection once the real meaning renders in. */
watch(loading, (isLoading) => {
    if (!isLoading && open.value) void nextTick(reposition)
})

function handlePointerDown(event: PointerEvent) {
    if (open.value && !(event.target instanceof Element && event.target.closest('[data-global-lookup]'))) close()
}

/* A click always follows the mouseup/touchend that created a text selection, in the
 * same task — before any nextTick/microtask runs. So the decision to swallow that
 * click has to be made here, synchronously, not inside the async inspectSelection. */
let suppressNextClick = false

function armClickSuppression(target: EventTarget | null) {
    const extracted = extractValidSelection(target)
    if (!extracted) return

    const node = target instanceof Node ? target : null
    if (clickSuppressingAncestor(node) || clickSuppressingAncestor(extracted.range.commonAncestorContainer)) {
        suppressNextClick = true
    }
}

function handleCaptureClick(event: MouseEvent) {
    if (!suppressNextClick) return
    suppressNextClick = false
    event.preventDefault()
    event.stopPropagation()
    event.stopImmediatePropagation()
}

const handleMouseup = (event: MouseEvent) => {
    armClickSuppression(event.target)
    void nextTick(() => inspectSelection(event.target))
}
const handleTouchend = (event: TouchEvent) => {
    armClickSuppression(event.target)
    void nextTick(() => inspectSelection(event.target))
}

onMounted(() => {
    warmLocalDictionary()
    document.addEventListener('mouseup', handleMouseup)
    document.addEventListener('touchend', handleTouchend, { passive: true })
    document.addEventListener('pointerdown', handlePointerDown)
    document.addEventListener('click', handleCaptureClick, true)
    window.addEventListener('keydown', handleKeydown)
    window.addEventListener('resize', handleViewportChange)
    window.addEventListener('scroll', handleViewportChange, { passive: true })
})

onUnmounted(() => {
    document.removeEventListener('mouseup', handleMouseup)
    document.removeEventListener('touchend', handleTouchend)
    document.removeEventListener('pointerdown', handlePointerDown)
    document.removeEventListener('click', handleCaptureClick, true)
    window.removeEventListener('keydown', handleKeydown)
    window.removeEventListener('resize', handleViewportChange)
    window.removeEventListener('scroll', handleViewportChange)
})
</script>

<template>
    <div
        v-if="open"
        ref="popupRef"
        data-global-lookup
        class="fixed z-[70] max-h-[calc(100dvh-1rem)] w-[min(22rem,calc(100vw-1rem))] overflow-y-auto overscroll-contain rounded-2xl border border-gray-200 bg-white p-4 shadow-2xl [margin-bottom:env(safe-area-inset-bottom)] [margin-left:env(safe-area-inset-left)] [margin-right:env(safe-area-inset-right)]"
        :style="{ top: `${position.top}px`, left: `${position.left}px` }"
        role="dialog"
        :aria-label="t('vocabulary.lookup')"
        @mouseup.stop
        @touchend.stop
        @pointerdown.stop
    >
        <div class="flex items-start justify-between gap-3">
            <p class="wrap-anywhere text-xs text-gray-500" dir="ltr" lang="en">{{ selected }}</p>
            <button type="button" class="min-h-11 min-w-11 rounded-lg text-gray-500 hover:bg-gray-100" :aria-label="t('app.closeMenu')" @click="close">×</button>
        </div>

        <p v-if="loading" class="mt-3 text-sm text-gray-500">{{ t('vocabulary.lookupLoading') }}</p>
        <template v-else-if="word">
            <div class="mt-3">
                <WordMeaningsBlock
                    :word="selected"
                    :base-form="word.word"
                    :surface-form="selected"
                    :meaning="word.meaning"
                    :pos="word.pos"
                    :synonyms="word.synonyms"
                    :examples="word.examples"
                    :collocations="word.collocations"
                    :related-expressions="word.relatedExpressions"
                    :usage="word.usage"
                    :source="{ context, module: 'global-lookup', courseId: word.courseId, lessonId: word.lessonId }"
                />
                <p v-if="activeContextualMeaning" class="fa-text mt-2 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800" lang="fa">معنی در این جمله: {{ activeContextualMeaning }}</p>
                <p v-else-if="contextualAiLoading" class="mt-2 text-xs text-gray-500">{{ t('vocabulary.contextualMeaningLoading') }}</p>
            </div>
            <div v-if="context" class="mt-3 border-t border-gray-100 pt-3">
                <p class="flex items-start gap-1.5 text-xs leading-5 text-gray-500" dir="ltr" lang="en">
                    <span class="flex-1">{{ context }}</span>
                    <SpeechButton :text="context" lang="en-US" />
                </p>
                <p v-if="!activeContextualMeaning" class="fa-text mt-1 text-xs text-gray-600" lang="fa">{{ word.word }}: {{ word.meaning }}</p>

                <p v-if="sentenceTranslation" class="fa-text mt-2 text-xs text-gray-600" lang="fa">{{ sentenceTranslation }}</p>
                <p v-else-if="sentenceTranslationLoading" class="mt-2 text-xs text-gray-500">{{ t('vocabulary.translateSentenceLoading') }}</p>
                <template v-else>
                    <p v-if="sentenceTranslationError" class="mt-2 text-xs text-red-600">{{ t('vocabulary.translateSentenceError') }}</p>
                    <button type="button" class="mt-2 text-xs font-medium text-practice-700 hover:text-practice-600" @click="translateSentence">
                        {{ t('vocabulary.translateSentence') }}
                    </button>
                </template>
            </div>
        </template>
        <template v-else>
            <div class="mt-3 flex items-center gap-2">
                <span class="wrap-anywhere text-sm font-medium text-gray-900" dir="ltr" lang="en">{{ selected }}</span>
                <SpeechButton :text="selected" lang="en-US" />
            </div>
            <p class="mt-2 text-sm text-gray-600">{{ t('vocabulary.lookupNotFound') }}</p>

            <p v-if="aiExplainLoading" class="mt-3 text-sm text-gray-500">{{ t('vocabulary.aiExplainLoading') }}</p>
            <template v-else-if="aiExplanation">
                <p class="mt-1 text-[11px] font-medium uppercase tracking-wide text-amber-600">{{ t('vocabulary.aiExplainLabel') }}</p>
                <p class="fa-text mt-1 whitespace-pre-line text-sm text-gray-800">{{ aiExplanation }}</p>
            </template>
            <template v-else>
                <p v-if="aiExplainError" class="mt-2 text-sm text-red-600">{{ t('vocabulary.aiExplainError') }}</p>
                <button type="button" class="btn-secondary mt-2 px-3 py-1.5 text-sm" @click="explainWithAi">{{ t('vocabulary.explainWithAi') }}</button>
            </template>

            <div class="mt-2">
                <HardWordButton
                    :word-id="selected"
                    meaning=""
                    :source="{ context, module: 'global-lookup' }"
                />
            </div>
        </template>
    </div>
</template>
