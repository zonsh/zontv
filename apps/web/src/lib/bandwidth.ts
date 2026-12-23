import { accountLimit, cachedBitrate, measureBitrate, streamingBitrate, UNLIMITED_BITRATE, UNMEASURED_BITRATE, usableBitrate, type MeasuredBitrate } from '@zontv/core'
import { atHome } from './atHome'
import { storedJson, storeJson } from './deviceStorage'
import { meQuery } from './profile'
import { askNow, queryClient } from './queryClient'
import { getApi, useSession, userId } from './session'

const CACHE_KEY = 'zontv.bandwidth'
/** With the browser's data saver on, nothing is measured: its own estimate, or this. */
const SAVE_DATA_BITRATE = 4_000_000

/** The Network Information API, where the browser has it (Chromium). */
const connection = () =>
  (navigator as Navigator & { connection?: { saveData?: boolean; downlink?: number } }).connection

/**
 * Measured throughput to the server in bits per second, using Jellyfin's own test endpoint (the
 * measuring is core's, shared with the app). This decides whether a file can play as is: over
 * Tailscale from another network the home upload is often far below a remux's bitrate, and
 * asking for more than the link carries means a stream that never stops buffering.
 */
function measure(): Promise<number> {
  return measureBitrate(getApi(), () => performance.now())
}

let inflight: Promise<number> | null = null

/**
 * The bitrate to ask the server for, measured at most every 15 minutes per server (and remembered
 * across tabs: a phone opens a new one for each visit). Asked for when a title is about to play (a
 * Play button under the pointer or focused, or pressed), not on every title's page: so the player
 * seldom waits for it, and browsing costs no test bytes.
 */
export function maxStreamingBitrate(): Promise<number> {
  inflight ??= withinLimits().finally(() => (inflight = null))
  return inflight
}

/**
 * What the connection carries, and no more than the account may use away from home (core's rule,
 * as on the phone). At home, where the films come over the home network (atHome.ts), neither:
 * nothing is measured, and any file plays as it is.
 */
async function withinLimits(): Promise<number> {
  if (await atHome()) return UNLIMITED_BITRATE
  const [estimate, cap] = await Promise.all([carried(), accountLimit(() => askNow(queryClient, meQuery(userId())))])
  return streamingBitrate({ estimate, accountCap: cap })
}

async function carried(): Promise<number | 'failed'> {
  // Data saver: no test bytes, and a modest stream (the browser's estimate, 4 Mbit/s at most).
  const saver = connection()
  if (saver?.saveData) return Math.min(SAVE_DATA_BITRATE, usableBitrate((saver.downlink ?? Infinity) * 1_000_000))
  try {
    return usableBitrate(
      await cachedBitrate({
        server: useSession.getState().session?.serverUrl ?? '',
        // Without storage: measured every time.
        read: () => storedJson<MeasuredBitrate>(CACHE_KEY),
        write: (measured) => storeJson(CACHE_KEY, measured),
        // A failed measure rejects, and nothing is kept.
        measure,
      }),
    )
  } catch {
    // The browser's own estimate where it has one, never more than core's middle value (as the
    // app); without one, core's middle value itself.
    return saver?.downlink ? Math.min(UNMEASURED_BITRATE, usableBitrate(saver.downlink * 1_000_000)) : 'failed'
  }
}
