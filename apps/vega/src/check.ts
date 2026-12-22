import { type Origin, originOf, originText } from './address.ts'

/** Why an address isn't ZonTV's, from the least said about it to the most. */
const WHYS = ['HTTPS', 'UNREACHABLE', 'TIMEOUT', 'REDIRECTS', 'STATUS', 'NOT_ZONTV', 'JELLYFIN'] as const
export type Why = (typeof WHYS)[number]

export type Found = { zontv: Origin } | { why: Why; origin: Origin; status?: number }

/** What a page is, by its HTML: every ZonTV build names its commit in it (apps/web/vite.config.ts). */
export function pageIs(html: string): 'zontv' | 'jellyfin' | 'other' {
  if (/<meta\s[^>]*name=["']?zontv-commit\b/.test(html)) return 'zontv'
  if (/<title>\s*Jellyfin|name=["']application-name["'] content=["']Jellyfin/i.test(html)) return 'jellyfin'
  return 'other'
}

/** Asks each address for ZonTV's page; the first that is ZonTV, else the answer that says most. */
export async function findZonTv(origins: Origin[], ask: typeof fetch = fetch, timeoutMs = 8000): Promise<Found> {
  let best: Exclude<Found, { zontv: Origin }> | undefined
  for (const origin of origins) {
    const found = await askOne(origin, ask, timeoutMs)
    if ('zontv' in found) return found
    if (!best || WHYS.indexOf(found.why) > WHYS.indexOf(best.why)) best = found
  }
  return best!
}

async function askOne(origin: Origin, ask: typeof fetch, timeoutMs: number): Promise<Found> {
  const stop = new AbortController()
  let late = false
  const timer = setTimeout(() => {
    late = true
    stop.abort()
  }, timeoutMs)
  try {
    const res = await ask(`${originText(origin)}/`, { headers: { Accept: 'text/html' }, signal: stop.signal })
    // fetch follows a server that sends on: ZonTV's address is the one it ends at. Never from https
    // down to http, though: what was asked for safely stays safe.
    const at = (res.url && originOf(res.url)) || origin
    if (origin.scheme === 'https' && at.scheme === 'http') return { why: 'REDIRECTS', origin }
    if (!res.ok) return { why: 'STATUS', origin: at, status: res.status }
    const page = pageIs(await res.text())
    return page === 'zontv' ? { zontv: at } : { why: page === 'jellyfin' ? 'JELLYFIN' : 'NOT_ZONTV', origin: at }
  } catch {
    // fetch doesn't say more than that it failed: an unknown name, a refused certificate and nobody there look alike.
    return { why: late ? 'TIMEOUT' : origin.scheme === 'https' ? 'HTTPS' : 'UNREACHABLE', origin }
  } finally {
    clearTimeout(timer)
  }
}
