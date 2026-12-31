<script setup lang="ts">
/**
 * Renders a word-level TokenOp[] diff (see services/answerDiff) so only the
 * words that actually changed are struck through — not the whole sentence.
 * Shared by every surface that shows an (original, corrected) pair:
 * ExercisePlayer, Conversation Tutor, Writing, Engineering Lab.
 */
import type { TokenOp } from '../../services/answerDiff'

defineProps<{
    ops: TokenOp[]
}>()
</script>

<template>
    <span class="inline-flex flex-wrap items-center gap-1.5" dir="ltr" lang="en">
        <template v-for="(op, index) in ops" :key="index">
            <span v-if="op.type === 'keep'">{{ op.text }}</span>
            <span v-else-if="op.type === 'replace'" class="rounded-lg bg-white/70 px-2 py-1">
                <span class="text-red-600 line-through">{{ op.learner }}</span>
                <span class="mx-1 text-gray-400">&rarr;</span>
                <span class="font-medium text-green-700">{{ op.expected }}</span>
            </span>
            <span v-else-if="op.type === 'missing'" class="rounded-lg bg-white/70 px-2 py-1">
                <span class="text-gray-400">+ </span>
                <span class="font-medium text-green-700">{{ op.expected }}</span>
            </span>
            <span v-else class="rounded-lg bg-white/70 px-2 py-1">
                <span class="text-red-600 line-through">{{ op.learner }}</span>
            </span>
        </template>
    </span>
</template>
