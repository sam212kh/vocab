import { onMounted, onUnmounted, ref } from 'vue'

/**
 * Tracks the on-screen keyboard via `window.visualViewport`. Needed because
 * `100svh`/`100dvh` stay fixed to the keyboard-closed size on several mobile
 * browsers (notably iOS Safari without `interactive-widget=resizes-content`),
 * so a layout sized with those units keeps a sticky-bottom footer below the
 * fold once the keyboard opens. `visualViewport.height` reports the actually
 * visible area and does shrink, so it's the real source of truth here.
 *
 * `keyboardOpen` is a heuristic (viewport shrunk >120px from its
 * keyboard-closed baseline) rather than a real browser signal, since no such
 * signal exists; it's only used to pick a more compact layout, not for
 * anything that must be exact.
 */
export function useKeyboardViewport() {
    const viewportHeight = ref<number | null>(null)
    const keyboardOpen = ref(false)

    let baselineHeight: number | null = null

    function update() {
        const vv = window.visualViewport
        if (!vv) return
        viewportHeight.value = vv.height
        if (baselineHeight === null || vv.height > baselineHeight) baselineHeight = vv.height
        keyboardOpen.value = baselineHeight - vv.height > 120
    }

    onMounted(() => {
        const vv = window.visualViewport
        if (!vv) return
        baselineHeight = vv.height
        viewportHeight.value = vv.height
        vv.addEventListener('resize', update)
        vv.addEventListener('scroll', update)
    })

    onUnmounted(() => {
        const vv = window.visualViewport
        if (!vv) return
        vv.removeEventListener('resize', update)
        vv.removeEventListener('scroll', update)
    })

    return { viewportHeight, keyboardOpen }
}
