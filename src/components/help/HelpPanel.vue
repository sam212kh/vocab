<script setup lang="ts">
import { computed, ref } from 'vue'

import SpeechButton from '../ui/SpeechButton.vue'
import { useLocale } from '../../services/locale'
import { buildHelpRequest, helpView, requestHelp } from '../../services/guidedHelp'
import { requestModelAnswer } from '../../services/aiClient'

import type { HelpKind, HelpResult, HelpTask, HelpContext, HelpSettings } from '../../services/guidedHelp'
import type { ModelAnswerHelp } from '../../services/aiClient'

/**
 * The three help controls — "I don't know" / "Give me a hint" / "Show an example" — and the
 * teaching they reveal. ONE component for every activity where the learner must produce
 * English, so help always looks and behaves the same and is never more than a tap away.
 *
 * It never records evidence itself: it reports what happened (`helped` / `failed`) and the
 * parent decides which item the evidence belongs to.
 */
const props = withDefaults(defineProps<{
    task: HelpTask
    settings: HelpSettings
    /** Last few turns, so a conversational answer fits what was just said. */
    context?: HelpContext | null
    disabled?: boolean
    /**
     * Render ONLY the three controls. For hosts that show the teaching card somewhere else
     * (a chat shows it in the message flow), so the answer is not printed twice.
     */
    compact?: boolean
}>(), { context: null, disabled: false, compact: false })

const emit = defineEmits<{
    /** Help was shown. `kind` tells the parent how to classify the next answer. */
    helped: [kind: HelpKind, help: ModelAnswerHelp]
    /** The learner pressed "I don't know" and the model answer was shown. For fixed-answer exercises the parent reveals the correct answer and hands the turn back. */
    gaveUp: [help: ModelAnswerHelp]
    /** Help could not be produced. Nothing was taught and nothing should be recorded. */
    failed: [message: string]
}>()

const { t } = useLocale()

const loading = ref(false)
const error = ref('')
const kind = ref<HelpKind | null>(null)
const help = ref<ModelAnswerHelp | null>(null)

const view = computed(() => (help.value && kind.value ? helpView(kind.value, help.value) : null))

async function ask(requested: HelpKind) {
    if (loading.value) return

    loading.value = true
    error.value = ''

    const result: HelpResult = await requestHelp(requestModelAnswer, buildHelpRequest(props.task, props.settings, props.context))

    loading.value = false

    if (result.source !== 'help') {
        error.value = result.message
        emit('failed', result.message)
        return
    }

    kind.value = requested
    help.value = result.help
    emit('helped', requested, result.help)
    if (requested === 'dont-know') emit('gaveUp', result.help)
}

defineExpose({ reset: () => { help.value = null; kind.value = null; error.value = '' } })
</script>

<template>
    <div class="space-y-3" data-testid="help-panel">
        <!-- The three controls. Always visible; the learner never has to type a request. -->
        <div class="flex flex-wrap gap-2" role="group" :aria-label="t('help.tryTitle')">
            <button
                type="button"
                data-testid="help-dont-know"
                class="min-h-11 rounded-xl border border-accent/30 bg-white px-3 py-2 text-sm font-medium text-accent-ink transition hover:bg-accent-soft focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-accent/30 disabled:opacity-50"
                :disabled="disabled || loading"
                @click="ask('dont-know')"
            >
                {{ t('help.dontKnow') }}
            </button>
            <button
                type="button"
                data-testid="help-hint"
                class="min-h-11 rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm text-gray-700 transition hover:bg-gray-50 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-accent/30 disabled:opacity-50"
                :disabled="disabled || loading"
                @click="ask('hint')"
            >
                {{ t('help.hint') }}
            </button>
            <button
                type="button"
                data-testid="help-example"
                class="min-h-11 rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm text-gray-700 transition hover:bg-gray-50 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-accent/30 disabled:opacity-50"
                :disabled="disabled || loading"
                @click="ask('example')"
            >
                {{ t('help.example') }}
            </button>
        </div>

        <template v-if="!compact">
        <p v-if="loading" class="text-sm text-gray-500" role="status" aria-live="polite">{{ t('help.loading') }}</p>

        <div v-else-if="error" class="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm" role="alert" data-testid="help-error">
            <p class="text-amber-800">{{ error }}</p>
            <p class="mt-1 text-xs text-amber-700">{{ t('help.unavailable') }}</p>
        </div>

        <!-- Teaching card -->
        <div v-else-if="help && view" class="space-y-4 rounded-2xl border border-accent/30 bg-accent-soft/40 p-4" role="region" :aria-label="t('help.modelTitle')" data-testid="help-card">
            <!-- Hint tier: a nudge and an opening, never the full answer -->
            <template v-if="!view.showModel">
                <div>
                    <p class="eyebrow text-accent-ink">{{ t('help.hintTitle') }}</p>
                    <p v-if="view.hint" class="mt-1 font-display text-lg text-gray-900" dir="ltr" lang="en">{{ view.hint }}</p>
                    <p v-if="view.hintPersian" class="fa-text mt-1 text-sm text-gray-600" dir="rtl" lang="fa">{{ view.hintPersian }}</p>
                </div>
                <div v-if="view.opening">
                    <p class="eyebrow text-accent-ink">{{ t('help.openingTitle') }}</p>
                    <p class="mt-1 flex items-start gap-2">
                        <span class="font-display text-lg font-semibold text-gray-900" dir="ltr" lang="en">{{ view.opening }}…</span>
                        <SpeechButton :text="view.opening" :label="view.opening" />
                    </p>
                    <p v-if="view.openingPersian" class="fa-text mt-1 text-sm text-gray-600" dir="rtl" lang="fa">{{ view.openingPersian }}</p>
                </div>
                <p class="text-xs text-gray-500">{{ t('help.hintNote') }}</p>
            </template>

            <!-- Model tier: the complete answer and the language it uses -->
            <template v-else>
                <div>
                    <p class="eyebrow text-accent-ink">{{ t('help.modelTitle') }}</p>
                    <p class="mt-1 flex items-start gap-2">
                        <span class="min-w-0 flex-1 font-display wrap-anywhere text-xl font-semibold text-gray-900" dir="ltr" lang="en">{{ help.modelAnswer }}</span>
                        <SpeechButton :text="help.modelAnswer" :label="help.modelAnswer" />
                    </p>
                    <p class="fa-text mt-1 text-base text-gray-700" dir="rtl" lang="fa">{{ help.modelAnswerPersian }}</p>
                </div>

                <div v-if="help.vocabulary.length">
                    <p class="eyebrow text-accent-ink">{{ t('help.vocabularyTitle') }}</p>
                    <ul class="mt-2 space-y-2">
                        <li v-for="item in help.vocabulary" :key="item.english" class="text-sm">
                            <p class="flex items-start gap-2">
                                <span class="min-w-0 flex-1">
                                    <span class="font-semibold text-gray-900" dir="ltr" lang="en">{{ item.english }}</span>
                                    <span class="fa-text mr-2 text-gray-600" dir="rtl" lang="fa">{{ item.persian }}</span>
                                </span>
                                <SpeechButton :text="item.english" :label="item.english" />
                            </p>
                            <p v-if="item.why" class="mt-0.5 text-gray-700" dir="ltr" lang="en">{{ item.why }}</p>
                            <p v-if="item.whyPersian" class="fa-text text-xs text-gray-500" dir="rtl" lang="fa">{{ item.whyPersian }}</p>
                        </li>
                    </ul>
                </div>

                <div v-if="help.patterns.length">
                    <p class="eyebrow text-accent-ink">{{ t('help.patternsTitle') }}</p>
                    <ul class="mt-2 space-y-2">
                        <li v-for="item in help.patterns" :key="item.pattern" class="rounded-xl border border-accent/20 bg-white/70 p-3 text-sm">
                            <p class="font-semibold text-accent-ink" dir="ltr" lang="en">{{ item.pattern }}</p>
                            <p class="fa-text text-gray-600" dir="rtl" lang="fa">{{ item.persian }}</p>
                            <p v-if="item.example" class="mt-1 flex items-start gap-2 text-gray-800">
                                <span class="min-w-0 flex-1" dir="ltr" lang="en">{{ item.example }}</span>
                                <SpeechButton :text="item.example" :label="item.example" />
                            </p>
                            <p v-if="item.examplePersian" class="fa-text text-xs text-gray-500" dir="rtl" lang="fa">{{ item.examplePersian }}</p>
                        </li>
                    </ul>
                </div>

                <div v-if="help.grammarNote">
                    <p class="eyebrow text-accent-ink">{{ t('help.grammarTitle') }}</p>
                    <p class="mt-1 text-sm text-gray-800" dir="ltr" lang="en">{{ help.grammarNote }}</p>
                    <p v-if="help.grammarNotePersian" class="fa-text text-xs text-gray-600" dir="rtl" lang="fa">{{ help.grammarNotePersian }}</p>
                </div>

                <p class="text-xs text-gray-600">{{ t('help.tryNote') }}</p>
            </template>
        </div>

        <p v-else class="text-xs text-gray-400">{{ t('help.note') }}</p>
        </template>
    </div>
</template>
