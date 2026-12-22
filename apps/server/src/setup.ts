import type { IncomingMessage, ServerResponse } from 'node:http'
import { config } from './config.ts'
import { jellyfinSetting } from './settings.ts'

/**
 * The first start: whether the Jellyfin server answers at the address given, said in the log and,
 * until it has answered once, on a page in place of the app. After that the app itself says when
 * Jellyfin is away for a while (ConnectionNotice).
 */

type Problem = 'unset' | 'invalid' | 'path' | 'unreachable' | 'notJellyfin'
let state: 'checking' | 'ok' | Problem = 'checking'
let once = false

/** Whether Jellyfin has answered since the server started. */
export const answered = () => once

const RETRY_MS = 5_000
const SAY_AGAIN_MS = 10 * 60_000

async function look(): Promise<'ok' | Problem> {
  let url: URL
  try {
    url = new URL(config.jellyfin)
    if (!/^https?:$/.test(url.protocol)) return 'invalid'
  } catch {
    return 'invalid'
  }
  // What the server asks Jellyfin itself goes to the root of its address.
  if (url.pathname !== '/') return 'path'
  try {
    const res = await fetch(new URL('/System/Info/Public', url), { signal: AbortSignal.timeout(5_000) })
    const info = res.ok ? ((await res.json().catch(() => undefined)) as { Version?: string; Id?: string } | undefined) : undefined
    if (info?.Version && info.Id) return 'ok'
    // Jellyfin answers 503 while it starts up.
    return res.status === 503 ? 'unreachable' : 'notJellyfin'
  } catch {
    return jellyfinSetting() ? 'unreachable' : 'unset'
  }
}

const SAID: Record<Problem, { title: string; text: string }> = {
  unset: {
    title: 'Where is your Jellyfin server?',
    text: 'Set JELLYFIN_URL to its address, for example http://192.168.1.10:8096, and start ZonTV again. In Docker, "localhost" is the container itself: use the address of the machine Jellyfin runs on.',
  },
  invalid: { title: "JELLYFIN_URL isn't an address", text: 'It should look like http://192.168.1.10:8096. Correct it and start ZonTV again.' },
  path: {
    title: "JELLYFIN_URL can't have a path",
    text: 'ZonTV needs Jellyfin at the root of its address, as in http://192.168.1.10:8096. If Jellyfin has a base URL set (Dashboard, Networking), clear it.',
  },
  unreachable: {
    title: "Jellyfin doesn't answer",
    text: 'Is it running, and is JELLYFIN_URL right as seen from the machine ZonTV runs on? In Docker, "localhost" is the container itself: use the address of the machine Jellyfin runs on, or its service name in the same compose file. ZonTV keeps trying and opens by itself.',
  },
  notJellyfin: { title: "That isn't a Jellyfin server", text: 'Something answers at JELLYFIN_URL, but not as Jellyfin does. Check the port (Jellyfin usually has 8096) and start ZonTV again.' },
}

/** Asks until Jellyfin answers once; each problem is logged when it appears, then now and again. */
export function watchJellyfin(): void {
  let said = ''
  let saidAt = 0
  const ask = async () => {
    state = await look()
    if (state === 'ok') {
      once = true
      return console.log(`jellyfin: found at ${config.jellyfin}`)
    }
    if (state !== said || Date.now() - saidAt > SAY_AGAIN_MS) {
      said = state
      saidAt = Date.now()
      console.error(`jellyfin: ${SAID[state].title} (${config.jellyfin}) ${SAID[state].text}`)
    }
    setTimeout(() => void ask(), RETRY_MS).unref()
  }
  void ask()
}

/**
 * /zontv/health: the server is up (docker's health check), and whether it has found Jellyfin. Any
 * origin may read it: the TV app asks it, from its own page, whether an address is a ZonTV.
 * `accounts`: apps that can sign in to ZonTV's own accounts here (accounts.ts).
 */
export function serveHealth(res: ServerResponse): void {
  res.setHeader('Content-Type', 'application/json')
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('Access-Control-Allow-Origin', '*')
  res.end(JSON.stringify({ app: 'zontv', jellyfin: state, ...(config.accounts && { accounts: true }) }))
}

/** Opened at home (an IP address, a single name, .local and the like): there the page may name addresses. */
const atHome = (host: string) => /^(\d{1,3}\.){3}\d{1,3}$|^\[|^[^.]+$|\.(local|lan|home)$/i.test(host.replace(/:\d+$/, ''))

const escape = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`)

/** The page in place of the app; false for what isn't a page (the app's files go out as ever). */
export function serveSetup(req: IncomingMessage, res: ServerResponse, path: string): boolean {
  if (/\.\w+$/.test(path)) return false
  const { title, text } = state === 'checking' || state === 'ok' ? { title: 'Looking for Jellyfin…', text: '' } : SAID[state]
  const address = atHome(String(req.headers.host ?? '')) ? `<p><code>${escape(config.jellyfin)}</code></p>` : ''
  res.statusCode = 503
  res.setHeader('Content-Type', 'text/html; charset=utf-8')
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('Retry-After', String(RETRY_MS / 1000))
  res.end(`<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="refresh" content="${RETRY_MS / 1000}">
<title>ZonTV</title>
<style>
  html { color-scheme: dark; background: #010101; color: #f6f6f4; font: 18px/1.55 system-ui, sans-serif }
  body { max-width: 34rem; margin: 0 auto; padding: 22vh 1.5rem 4rem }
  h1 { font-size: 1.9rem; font-weight: 500; line-height: 1.2; margin: 0 0 1rem }
  p { margin: 0 0 1rem; opacity: .8 }
  code { font: .9em ui-monospace, monospace }
</style>
<h1>${escape(title)}</h1>
<p>${escape(text)}</p>
${address}
</html>
`)
  return true
}
