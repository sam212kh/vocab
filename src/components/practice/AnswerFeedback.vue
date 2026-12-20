<script setup lang="ts">
import AppIcon from '../ui/AppIcon.vue'
import SpeechButton from '../ui/SpeechButton.vue'
import ReportMistakeButton from '../report/ReportMistakeButton.vue'
import { useLocale } from '../../services/locale'

/** Feedback panel shown after an answer: outcome, the correct answer when wrong, optional extra (audio, meaning). */
defineProps<{
    correct: boolean
    answer?: string
    /** Identifies the exercise item this feedback is for, so a mistake report can be filed against it. Omit to hide the report button (e.g. when the caller has no stable item id). */
    reportContentId?: string
}>()

const { t } = useLocale()
</script>

<template>
    <div
        class="rounded-2xl border p-4"
        :class="correct ? 'border-green-600/25 bg-green-50' : 'border-red-600/25 bg-red-50'"
        role="status"
        data-testid="feedback"
    >
        <p class="flex items-center gap-2 font-semibold" :class="correct ? 'text-green-600' : 'text-red-600'">
            <AppIcon :name="correct ? 'check' : 'close'" :size="18" />
            {{ correct ? t('dashboard.correct') : t('journey.notQuite') }}
        </p>
        <div v-if="!correct && answer" class="mt-2">
            <p class="text-xs text-gray-400">{{ t('journey.correctAnswer') }}</p>
            <p class="flex items-start gap-1.5 wrap-anywhere text-lg font-semibold text-gray-900" dir="ltr">
                <span class="flex-1">{{ answer }}</span>
                <SpeechButton :text="answer" lang="en-US" />
            </p>
        </div>
        <div v-if="$slots.default" class="mt-2 text-sm text-gray-600"><slot /></div>
        <ReportMistakeButton
            v-if="reportContentId"
            class="mt-2"
            :content-id="reportContentId"
            :content-label="answer ?? ''"
            content-context="practice-exercise"
            compact
        />
    </div>
</template>
