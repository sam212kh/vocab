import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { useClickGuard } from './useClickGuard'

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

describe('useClickGuard', () => {
    it('fires the single-click handler after the grace period', () => {
        const onSingleClick = vi.fn()
        const guard = useClickGuard(onSingleClick)

        guard.click('a')
        expect(onSingleClick).not.toHaveBeenCalled()

        vi.advanceTimersByTime(280)
        expect(onSingleClick).toHaveBeenCalledWith('a')
        expect(onSingleClick).toHaveBeenCalledTimes(1)
    })

    it('never fires when a double-click cancels it first (word-lookup gesture)', () => {
        const onSingleClick = vi.fn()
        const guard = useClickGuard(onSingleClick)

        guard.click('a')
        guard.cancelPending()
        vi.advanceTimersByTime(1000)

        expect(onSingleClick).not.toHaveBeenCalled()
    })

    it('a second click before the grace period elapses replaces the pending value, not stacks it', () => {
        const onSingleClick = vi.fn()
        const guard = useClickGuard(onSingleClick)

        guard.click('a')
        guard.click('b')
        vi.advanceTimersByTime(280)

        expect(onSingleClick).toHaveBeenCalledTimes(1)
        expect(onSingleClick).toHaveBeenCalledWith('b')
    })

    it('a later click after a cancelled one still fires normally', () => {
        const onSingleClick = vi.fn()
        const guard = useClickGuard(onSingleClick)

        guard.click('a')
        guard.cancelPending()
        guard.click('b')
        vi.advanceTimersByTime(280)

        expect(onSingleClick).toHaveBeenCalledTimes(1)
        expect(onSingleClick).toHaveBeenCalledWith('b')
    })
})
