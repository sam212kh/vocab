<script setup lang="ts">
import { ref, watch } from 'vue'

import SpeechButton from '../ui/SpeechButton.vue'
import WordMeaningsBlock from '../learn/WordMeaningsBlock.vue'
import { resolveExpressionMeanings } from '../../services/labExpressions'
import { loadManifest } from '../../services/vocabulary'
import { resolveFullHardWords } from '../../services/hardWordsLookup'
import { useLocale } from '../../services/locale'

import type { ResolvedMeanings } from '../../services/labExpressions'
import type { LabExpression } from '../../types/engineeringLab'
import type { Word } from '../../types/vocabulary'

/**
 * One Lab expression: English + audio, EVERY Persian meaning (each playable), context, examples, save to
 * Hard Words. Meanings come only from the vocabulary library or reviewed authored glosses; if neither is
 * available the card says so instead of showing a guess.
 */
const props = defineProps<{
    expression: LabExpression
    moduleId: string
    allowUnreviewed: boolean
}>()

const { t } = useLocale()
const resolved = ref<ResolvedMeanings | null>(null)

async function libraryLookup(word: string): Promise<Word | null> {
    const { found } = await resolveFullHardWords([word], await loadManifest())

    return found[0] ?? null
}

watch(
    () => [props.expression, props.allowUnreviewed] as const,
    async () => {
        resolved.value = null
        resolved.value = await resolveExpressionMeanings(props.expression, { allowUnreviewed: props.allowUnreviewed, lookup: libraryLookup })
    },
    { immediate: true },
)
</script>

<template>
    <article class="surface p-4 sm:p-5" :aria-label="expression.english">
        <template v-if="resolved?.status === 'ok'">
            <WordMeaningsBlock
                :word="expression.english"
                :meaning="resolved.meanings.join('؛ ')"
                :examples="expression.examples"
                :source="{ module: 'engineering-lab', context: moduleId, lessonId: moduleId }"
            />

            <ul class="mt-2 flex flex-wrap gap-x-4 gap-y-1" :aria-label="t('lab.persianAudio')">
                <li v-for="meaning in resolved.meanings" :key="meaning" class="flex items-center gap-1">
                    <SpeechButton :text="meaning" lang="fa-IR" :label="meaning" />
                    <span class="fa-text text-sm text-gray-600" lang="fa">{{ meaning }}</span>
                </li>
            </ul>

            <p v-if="resolved.unreviewed" class="mt-2 inline-block rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-800">{{ t('lab.unreviewed') }}</p>
        </template>

        <template v-else>
            <h3 class="text-2xl font-bold text-gray-900" dir="ltr" lang="en">{{ expression.english }}</h3>
            <p v-if="resolved" class="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900" role="status">
                {{ resolved.reason === 'unreviewed' ? t('lab.meaning.unreviewed') : resolved.reason === 'not-in-library' ? t('lab.meaning.notInLibrary') : t('lab.meaning.missing') }}
            </p>
        </template>

        <p class="mt-3 text-sm text-gray-700">
            <span class="font-semibold">{{ t('lab.use.context') }}:</span>
            <span dir="ltr" lang="en"> {{ expression.context }}</span>
        </p>
        <p class="fa-text mt-1 text-sm text-gray-500" lang="fa">{{ expression.contextPersian }}</p>
    </article>
</template>
