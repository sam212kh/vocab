/** A double-click to inspect a word inside a clickable choice (e.g. a multiple-choice
 *  option) fires its native `click` event immediately on the first press, before the
 *  second click can ever select text — so the choice gets committed before the word
 *  lookup has a chance to happen. Delay the click's effect briefly and cancel it if a
 *  `dblclick` follows, so a double-click never commits a choice. */
const DBLCLICK_GRACE_MS = 280

export function useClickGuard<T>(onSingleClick: (value: T) => void) {
    let pendingTimer: ReturnType<typeof setTimeout> | null = null

    function click(value: T) {
        if (pendingTimer) clearTimeout(pendingTimer)
        pendingTimer = setTimeout(() => {
            pendingTimer = null
            onSingleClick(value)
        }, DBLCLICK_GRACE_MS)
    }

    function cancelPending() {
        if (pendingTimer) clearTimeout(pendingTimer)
        pendingTimer = null
    }

    return { click, cancelPending }
}
