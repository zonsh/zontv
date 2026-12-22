/**
 * Seeking with the remote: presses add up to one jump that is made once they rest, so five quick
 * presses are one seek of 50 seconds rather than five the server has to answer; held down, the
 * jump grows the longer it's held. Plain functions, so they're tested without a player.
 */

export const STEP_MS = 10_000
/** How long after the last press the jump is made. */
export const SETTLE_MS = 450
/** While held, a step this often. */
export const HOLD_TICK_MS = 150

const within = (ms: number, length: number) => Math.max(0, length > 0 ? Math.min(ms, length - 1000) : ms)

/** Where one press goes from `from`: the place a jump not yet made is heading for, or the current time. */
export const press = (from: number, direction: 1 | -1, length: number): number => within(from + direction * STEP_MS, length)

/** Where a tick of holding goes, after `heldMs`: 10 seconds at first, a minute and a half at most. */
export function hold(from: number, direction: 1 | -1, heldMs: number, length: number): number {
  const step = Math.min(90_000, STEP_MS * (1 + Math.floor(heldMs / 1000) * 1.5))
  return within(from + direction * step, length)
}

/** Whether the next episode's card is up: from the credits where they're known, else 20 seconds before the end. */
export const UP_NEXT_LEAD_MS = 20_000
export function upNextDue(time: number, length: number, creditsAt?: number): boolean {
  if (length <= 0) return false
  const from = creditsAt !== undefined && creditsAt > 0 && creditsAt < length ? creditsAt : length - UP_NEXT_LEAD_MS
  return time >= Math.max(1, from)
}

/** How far a finger goes sideways on the remote before it means a seek: a thumb at rest drifts. */
const DRIFT = 90
/** Where a finger sliding `x` points along the remote takes the film from `from`: a whole swipe across is 4 minutes. */
export function slide(from: number, x: number, y: number, length: number): number | undefined {
  if (Math.abs(x) < DRIFT || Math.abs(x) < Math.abs(y) * 1.5) return undefined
  return within(from + (x - Math.sign(x) * DRIFT) * (240_000 / SWIPE), length)
}
/** A swipe across the remote, as tvOS measures it in points. */
const SWIPE = 1920
