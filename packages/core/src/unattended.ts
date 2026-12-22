/**
 * "Still watching?": a player left on (or someone asleep) would stream a whole season, on mobile
 * data too, and mark it all watched. Both clients count the episodes that started by themselves
 * since the last touch or key, and after a few the next one waits to be asked for.
 */

/** Episodes that started by themselves, with no touch or key in between, before the next one asks first. */
export const STILL_WATCHING_AFTER = 3

/** A touch or key this recent started the next episode itself, not the countdown (ms). */
export const BY_HAND_MS = 1000

/** Whether an episode starting now started by itself: no touch or key within BY_HAND_MS (both times on one clock). */
export function startedByItself(nowMs: number, lastTouchMs: number): boolean {
  return nowMs - lastTouchMs > BY_HAND_MS
}

/**
 * One more episode starting, after `count` that started by themselves: by hand starts the count
 * again; by itself it counts, unless enough already have, when it asks first instead (and the
 * count stays until someone answers, which is a touch).
 */
export function nextUnattended(count: number, { byItself }: { byItself: boolean }): { count: number; ask: boolean } {
  if (!byItself) return { count: 0, ask: false }
  if (count >= STILL_WATCHING_AFTER) return { count, ask: true }
  return { count: count + 1, ask: false }
}
