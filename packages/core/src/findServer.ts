import type { Api } from '@jellyfin/sdk'
import { getSystemApi } from '@jellyfin/sdk/lib/utils/api/system-api'
import { normalizeServerUrl, onlyAtHome } from './server'

/** Names no one outside a home network or its own private one (Tailscale) reaches: plain http is fine there. */
const PRIVATE = /(^|\.)(home\.arpa|internal|fritz\.box|ts\.net)$/i

/** Plain http to somewhere on the open internet, where anyone on the way could read the password. */
export function isInsecure(url: string): boolean {
  const host = /^http:\/\/([^/:]+)/i.exec(url)?.[1]
  return !!host && !onlyAtHome(url) && !PRIVATE.test(host)
}

/**
 * The address as typed made whole, once a Jellyfin server answers there: at the address itself, or
 * under /jellyfin, where a ZonTV server passes it through (ZonTV answers any path with its own
 * page: only Jellyfin's answer has an id).
 */
export async function findServer(typed: string, createApi: (url: string) => Api): Promise<{ url: string; name: string } | 'insecure' | 'unreachable'> {
  const address = normalizeServerUrl(typed)
  if (!address) return 'unreachable'
  if (isInsecure(address)) return 'insecure'
  for (const url of [address, `${address}/jellyfin`]) {
    const info = await getSystemApi(createApi(url))
      .getPublicSystemInfo()
      .then((r) => r.data)
      .catch(() => undefined)
    if (typeof info?.Id === 'string') return { url, name: info.ServerName || url }
  }
  return 'unreachable'
}
