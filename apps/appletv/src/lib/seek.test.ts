import { describe, expect, it } from 'vitest'
import { hold, press, slide, STEP_MS, upNextDue } from './seek'

const HOUR = 3_600_000

describe('seeking with the remote', () => {
  it('adds presses up, within the film', () => {
    const twice = press(press(60_000, 1, HOUR), 1, HOUR)
    expect(twice).toBe(60_000 + 2 * STEP_MS)
    expect(press(4_000, -1, HOUR)).toBe(0)
    // Never onto the very end, which would close the player.
    expect(press(HOUR - 2_000, 1, HOUR)).toBe(HOUR - 1000)
  })

  it('goes on where the length isn’t known yet', () => expect(press(0, 1, 0)).toBe(STEP_MS))

  it('goes faster the longer it’s held, up to a limit', () => {
    const steps = [0, 1500, 4000, 60_000].map((held) => hold(0, 1, held, 10 * HOUR))
    expect(steps).toEqual([10_000, 25_000, 70_000, 90_000])
    expect(hold(5_000, -1, 60_000, HOUR)).toBe(0)
  })
})

describe('a finger along the remote', () => {
  it('seeks once it clearly goes sideways', () => {
    expect(slide(600_000, 60, 0, HOUR)).toBeUndefined()
    expect(slide(600_000, 200, 400, HOUR)).toBeUndefined()
    expect(slide(600_000, 90 + 1920, 0, HOUR)).toBe(840_000)
    expect(slide(60_000, -90 - 1920, 10, HOUR)).toBe(0)
  })
})

describe('the next episode’s card', () => {
  it('comes at the credits, else 20 seconds before the end', () => {
    expect(upNextDue(1_300_000, 1_440_000, 1_290_000)).toBe(true)
    expect(upNextDue(1_300_000, 1_440_000)).toBe(false)
    expect(upNextDue(1_421_000, 1_440_000)).toBe(true)
  })
  it('takes no word of credits outside the episode, nor shows before its length is known', () => {
    expect(upNextDue(10, 1_440_000, 0)).toBe(false)
    expect(upNextDue(10, 0, 5)).toBe(false)
  })
})
