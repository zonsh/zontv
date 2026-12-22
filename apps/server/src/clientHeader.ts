import type { IncomingMessage } from 'node:http'

/** What an app says of itself in its Authorization header (`MediaBrowser Client="…", Token="…"`). */
export type ClientFields = Partial<Record<'Client' | 'Device' | 'DeviceId' | 'Version' | 'Token', string>>

/** A value as it was before it was encoded; as it stands where it wasn't (a stray `%`). */
function decoded(value: string): string {
  try {
    return decodeURIComponent(value)
  } catch {
    return value
  }
}

const headerOf = (req: IncomingMessage) => String(req.headers.authorization ?? req.headers['x-emby-authorization'] ?? '')

export function clientFields(req: IncomingMessage): ClientFields {
  const out: Record<string, string> = {}
  // The first of a field given twice, as swapForJellyfin takes it.
  for (const m of headerOf(req).matchAll(/(\w+)="([^"]*)"/g)) out[m[1]!] ??= decoded(m[2]!)
  return out
}

/** The app's own header with this token in it, or none: how the server asks Jellyfin as that app. */
export function headerWith(req: IncomingMessage, token?: string): string {
  const f = clientFields(req)
  const fields = { Client: f.Client ?? 'ZonTV', Device: f.Device ?? 'ZonTV', DeviceId: f.DeviceId ?? 'zontv-server', Version: f.Version ?? '0', ...(token ? { Token: token } : {}) }
  return `MediaBrowser ${Object.entries(fields)
    .map(([name, value]) => `${name}="${encodeURIComponent(value)}"`)
    .join(', ')}`
}

/**
 * Where a request came from, as the proxy in front of ZonTV said it: passed on with whatever the
 * server asks for someone, as it is with what goes straight through. Jellyfin keeps accounts that
 * may only be used at home by it (docs/install.md, "Tell Jellyfin who is asking").
 */
export function forwarded(req: IncomingMessage): Record<string, string> {
  const out: Record<string, string> = {}
  for (const name of ['x-forwarded-for', 'x-forwarded-proto', 'x-forwarded-host', 'x-real-ip', 'forwarded', 'cf-connecting-ip']) {
    const value = req.headers[name]
    if (value) out[name] = String(value)
  }
  return out
}

const SYSTEMS: [RegExp, string][] = [
  [/web0s|webos/i, 'LG TV'],
  [/tizen/i, 'Samsung TV'],
  [/\bAFT\w+|fire ?tv/i, 'Fire TV'],
  [/android tv|googletv/i, 'Android TV'],
  [/iphone/i, 'iPhone'],
  [/ipad/i, 'iPad'],
  [/android/i, 'Android'],
  [/windows/i, 'Windows'],
  [/macintosh|mac os/i, 'Mac'],
  [/cros/i, 'Chromebook'],
  [/linux/i, 'Linux'],
]
const BROWSERS: [RegExp, string][] = [
  [/edg(e|a|ios)?\//i, 'Edge'],
  [/opr\/|opera/i, 'Opera'],
  [/firefox|fxios/i, 'Firefox'],
  [/chrome|crios/i, 'Chrome'],
  [/safari/i, 'Safari'],
]

/** What to call a device in the list of those signed in: the name it gives itself, or for the web app what it runs on. */
export function deviceName(req: IncomingMessage): string {
  const named = clientFields(req).Device
  if (named && named !== 'ZonTV Web') return named
  const agent = String(req.headers['user-agent'] ?? '')
  const system = SYSTEMS.find(([says]) => says.test(agent))?.[1]
  if (!system) return named ?? 'ZonTV'
  const browser = BROWSERS.find(([says]) => says.test(agent))?.[1]
  return / TV$/.test(system) || !browser ? system : `${system} · ${browser}`
}
