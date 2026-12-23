/** The settings for films over the home network (atHome.ts; docs/at-home.md). */
export interface HomeSettings {
  /** The addresses at home, as origins: `https://home.example.com`. */
  addresses: string[]
  /** Certificate files; without them something else in front does the https. */
  cert?: string
  key?: string
  /** Where to listen for it. */
  host: string
  port: number
  /** What is wrong with the settings: said once at the start, and the rest stays off. */
  problem?: string
}

/** The settings, read; undefined where ZONTV_HOME_URL isn't set. */
export function readHome(get: (name: string) => string | undefined): HomeSettings | undefined {
  const text = get('ZONTV_HOME_URL')
  if (!text) return undefined
  const off = (problem: string): HomeSettings => ({ addresses: [], host: '', port: 0, problem })
  const addresses: string[] = []
  for (const part of text.split(',').map((s) => s.trim()).filter(Boolean)) {
    let url: URL
    try {
      url = new URL(part)
    } catch {
      return off(`ZONTV_HOME_URL: ${part} isn't an address (https://home.example.com)`)
    }
    // Browsers load nothing over http into an https page, and a sign-in would cross the network readable.
    if (url.protocol !== 'https:') return off('ZONTV_HOME_URL has to begin with https://')
    if (url.pathname !== '/' || url.search) return off("ZONTV_HOME_URL can't have a path")
    addresses.push(url.origin)
  }
  if (!addresses.length) return undefined
  const cert = get('ZONTV_HOME_CERT')
  const key = get('ZONTV_HOME_KEY')
  if (!cert !== !key) return off('ZONTV_HOME_CERT and ZONTV_HOME_KEY belong together: one is missing')
  const listen = /^(?:(.*):)?(\d+)$/.exec(get('ZONTV_HOME_LISTEN') ?? (new URL(addresses[0]!).port || '443'))
  if (!listen) return off('ZONTV_HOME_LISTEN should look like 0.0.0.0:3443')
  return { addresses, cert, key, host: listen[1]?.replace(/^\[|\]$/g, '') || '0.0.0.0', port: Number(listen[2]) }
}
