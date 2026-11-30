import { describe, expect, it } from 'vitest'

import { advance, createQueue, current, isFinished, requeueDelayed } from './memoryLabQueue'

describe('memoryLabQueue', () => {
    it('starts at the first item and finishes after the last', () => {
        const state = createQueue(['a', 'b', 'c'])

        expect(current(state)).toBe('a')
        expect(isFinished(state)).toBe(false)

        const afterC = advance(advance(advance(state)))
        expect(isFinished(afterC)).toBe(true)
        expect(current(afterC)).toBeNull()
    })

    it('requeueDelayed never reinserts the word immediately next', () => {
        const state = createQueue(['a', 'b', 'c', 'd'])
        const requeued = requeueDelayed(state, 'a', x => x, 2)

        // position is still 0 ("a" just finished); the next TWO slots must not be "a"
        expect(requeued.items[requeued.position + 1]).not.toBe('a')
        expect(requeued.items[requeued.position + 2]).not.toBe('a')
    })

    it('requeueDelayed actually brings the word back later in the session', () => {
        const state = createQueue(['a', 'b', 'c'])
        const requeued = requeueDelayed(state, 'a', x => x, 1)

        expect(requeued.items.filter(x => x === 'a')).toHaveLength(2)
    })

    it('never requeues the same word twice in one session', () => {
        const state = createQueue(['a', 'b', 'c'])
        const once = requeueDelayed(state, 'a', x => x, 1)
        const twice = requeueDelayed(once, 'a', x => x, 1)

        expect(twice.items.filter(x => x === 'a')).toHaveLength(2) // not 3
    })

    it('clamps the insert point to the end of the queue instead of throwing', () => {
        const state = createQueue(['a', 'b'])
        const requeued = requeueDelayed(state, 'a', x => x, 50)

        expect(requeued.items).toHaveLength(3)
        expect(requeued.items[requeued.items.length - 1]).toBe('a')
    })
})
