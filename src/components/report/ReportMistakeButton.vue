<script setup lang="ts">
import { ref } from 'vue'
import { useRoute } from 'vue-router'

import AppIcon from '../ui/AppIcon.vue'
import BottomSheet from '../ui/BottomSheet.vue'
import { useContentReportsStore } from '../../stores/contentReports'
import { CONTENT_REPORT_CATEGORIES } from '../../types/report'
import type { ContentReportCategory } from '../../types/report'

/**
 * Compact "گزارش خطا" entry point, dropped into any learning surface that
 * shows reportable content (vocabulary meaning, example, grammar
 * explanation, exercise, ...). Opens a form in a BottomSheet over the
 * current screen — never navigates away, so lesson/exercise state is
 * untouched whether the learner submits or cancels.
 */
const props = withDefaults(defineProps<{
    contentId: string
    contentLabel: string
    contentContext: string
    /** Icon-only trigger for tight spaces (inline with a word/example). Defaults to icon + label. */
    compact?: boolean
}>(), {
    compact: false,
})

const route = useRoute()
const store = useContentReportsStore()

const open = ref(false)
const category = ref<ContentReportCategory | null>(null)
const description = ref('')
const submitted = ref(false)

function openSheet() {
    submitted.value = false
    open.value = true
}

function closeSheet() {
    open.value = false
}

function submit() {
    if (!category.value) return

    const result = store.submit({
        category: category.value,
        description: description.value,
        route: route.fullPath,
        contentId: props.contentId,
        contentLabel: props.contentLabel,
        contentContext: props.contentContext,
    })

    if (result === 'submitted') {
        submitted.value = true
        category.value = null
        description.value = ''
    } else {
        open.value = false
    }
}
</script>

<template>
    <button
        type="button"
        class="inline-flex items-center gap-1 rounded-full text-gray-400 transition hover:text-amber-700"
        :class="compact ? 'h-8 w-8 justify-center' : 'min-h-8 px-2 text-xs font-medium'"
        aria-label="گزارش خطا"
        title="گزارش خطا"
        @click="openSheet"
    >
        <AppIcon name="alert" :size="14" />
        <span v-if="!compact" class="fa-text" lang="fa">گزارش خطا</span>
    </button>

    <BottomSheet :open="open" title="گزارش خطا" @close="closeSheet">
        <div v-if="submitted" class="fa-text space-y-4 py-2 text-center" dir="rtl" lang="fa">
            <p class="text-base font-medium text-gray-900">گزارش شما ثبت شد. سپاس از کمک شما.</p>
            <button type="button" class="btn-secondary btn-lg w-full" @click="closeSheet">بستن</button>
        </div>

        <form v-else class="fa-text space-y-4" dir="rtl" lang="fa" @submit.prevent="submit">
            <p class="wrap-anywhere text-sm text-gray-500">
                مورد گزارش‌شده: <span class="font-medium text-gray-800" dir="ltr">{{ contentLabel }}</span>
            </p>

            <div class="space-y-2">
                <p class="text-sm font-medium text-gray-700">نوع مشکل</p>
                <div class="flex flex-col gap-2">
                    <label
                        v-for="option in CONTENT_REPORT_CATEGORIES"
                        :key="option.value"
                        class="flex min-h-11 items-center gap-2 rounded-xl border border-gray-200 px-3 py-2 text-sm text-gray-800 has-[:checked]:border-accent has-[:checked]:bg-accent-soft"
                    >
                        <input v-model="category" type="radio" name="report-category" :value="option.value" class="h-4 w-4">
                        {{ option.label }}
                    </label>
                </div>
            </div>

            <div class="space-y-1">
                <label for="report-description" class="text-sm font-medium text-gray-700">توضیح (اختیاری)</label>
                <textarea
                    id="report-description"
                    v-model="description"
                    rows="3"
                    maxlength="1000"
                    class="w-full rounded-xl border border-gray-200 p-3 text-sm text-gray-800"
                    placeholder="در صورت تمایل، مشکل را توضیح دهید…"
                />
            </div>

            <button type="submit" class="btn-primary btn-lg w-full" :disabled="!category">ارسال گزارش</button>
        </form>
    </BottomSheet>
</template>
