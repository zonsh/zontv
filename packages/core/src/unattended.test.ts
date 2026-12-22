import { describe, expect, it } from 'vitest'
import { BY_HAND_MS, STILL_WATCHING_AFTER, nextUnattended, startedByItself } from './unattended'

describe('still watching', () => {
  it('asks before the fourth episode that would start by itself', () => {
    expect(STILL_WATCHING_AFTER).toBe(3)
    let count = 0
    const asked: boolean[] = []
    for (let i = 0; i < 4; i++) {
      const step = nextUnattended(count, { byItself: true })
      asked.push(step.ask)
      count = step.count
    }
    expect(asked).toEqual([false, false, false, true])
    expect(count).toBe(3)
  })

  it('starts counting again after a start by hand', () => {
    expect(nextUnattended(3, { byItself: false })).toEqual({ count: 0, ask: false })
    expect(nextUnattended(2, { byItself: false })).toEqual({ count: 0, ask: false })
  })

  it('counts a start within a second of a touch as by hand', () => {
    expect(startedByItself(10_000, 10_000 - BY_HAND_MS)).toBe(false)
    expect(startedByItself(10_000, 9_500)).toBe(false)
    expect(startedByItself(10_000, 10_000 - BY_HAND_MS - 1)).toBe(true)
    expect(startedByItself(10_000, 0)).toBe(true)
  })
})
