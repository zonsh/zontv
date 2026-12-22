import { adminKey, config } from './config.ts'

/**
 * Jellyfin as the server itself asks it, with its API key (config.adminKey): for what no viewer
 * asks, the catalogue's sync and the new-episode watch. Never handed to an app.
 */
export async function admin<T>(path: string, timeout = 60_000): Promise<T> {
  const res = await fetch(new URL(path, config.jellyfin), {
    headers: { Authorization: `MediaBrowser Client="ZonTV server", Device="ZonTV server", DeviceId="zontv-server", Version="0.1.0", Token="${adminKey()}"` },
    signal: AbortSignal.timeout(timeout),
  })
  if (!res.ok) throw new Error(`Jellyfin ${path.split('?')[0]}: ${res.status}`)
  return (await res.json()) as T
}
