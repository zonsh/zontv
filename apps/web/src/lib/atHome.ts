import type { Api } from '@jellyfin/sdk'
import { create } from 'zustand'
import { isOwnServer } from './accounts'
import { store, stored } from './deviceStorage'
import { statusOf } from './errors'
import { clientFor, getApi, useSession } from './session'
import { boxApp } from '../tv/detect'

/*
 * Films straight over the home network (docs/at-home.md), where the server has an address there. The
 * page stays at the public address, sign-in and all; only a film's bytes, and the question how to
 * play it, take the short way while that address answers. Every film's address in the app is the
 * public one, and is turned into the one at home (`routed`) at the moment it is fetched: so whatever
 * fails there can be fetched the usual way instead.
 */

/**
 * `off`: the server has no address at home, or this page can't use one. `ask`: the browser wants to
 * be asked first (Chrome from 142 on, Firefox from 151 on), which only a press does. `blocked`: it was told no.
 */
export type Place = 'off' | 'looking' | 'home' | 'away' | 'ask' | 'blocked'

export const useAtHome = create<{ place: Place; base?: string }>(() => ({ place: 'off' }))

/** What the server told, at the public address: where it is at home, and what only it can prove there. */
interface Told {
  addresses: string[]
  key: string
}
let told: Told | undefined
/** The server gave no answer to that yet: asked again with the next look. */
let unasked = false

/** Long enough for a TV that has just been switched on; nothing waits for it but a film started right then. */
const LOOK_MS = 3_000
/** An answer from the next room takes milliseconds: without one after this long, it's gone. */
const CHECK_MS = 1_500
/** How long a film waits for the first look on a device that wasn't at home the last time. */
const HURRY_MS = 1_000
/** Whether it was, kept on the device. */
const LAST_KEY = 'zontv.atHome'
/** How often it is looked at with nothing going on. */
const AGAIN_MS = 60_000

const hex = (bytes: Uint8Array) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')

/** Whether this server, not some other machine at that address, answers at `base`. Nothing of the sign-in goes there before. */
async function answers(base: string, key: string, ms: number): Promise<boolean> {
  const nonce = hex(crypto.getRandomValues(new Uint8Array(16)))
  const stop = new AbortController()
  const timer = setTimeout(() => stop.abort(), ms)
  try {
    const res = await fetch(`${base}/zontv/at-home/check?nonce=${nonce}`, { signal: stop.signal, credentials: 'omit', redirect: 'error', cache: 'no-store', referrerPolicy: 'no-referrer' })
    const { proof } = (await res.json()) as { proof?: string }
    const text = new TextEncoder()
    const secret = await crypto.subtle.importKey('raw', text.encode(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
    return proof === hex(new Uint8Array(await crypto.subtle.sign('HMAC', secret, text.encode(`${base} ${nonce}`))))
  } catch {
    return false
  } finally {
    clearTimeout(timer)
  }
}

/** Asks the server where it is at home; none: it has no such address. Throws where it gave no answer. */
async function ask(): Promise<Told | undefined> {
  const res = await fetch('/zontv/at-home', { headers: { Authorization: getApi().authorizationHeader }, cache: 'no-store' })
  if (res.status >= 500 || res.status === 401) throw new Error(String(res.status))
  // An older server answers with the app itself.
  if (res.status !== 200 || !res.headers.get('content-type')?.includes('json')) return undefined
  const said = (await res.json()) as Told
  return said.addresses?.length && said.key ? said : undefined
}

/** What the browser says to a page from the internet reaching into the home network; undefined where it doesn't ask. */
async function permission(): Promise<PermissionState | undefined> {
  // The TV boxes' web views have nobody to ask, and don't: there it is simply tried.
  if (boxApp) return undefined
  for (const name of ['local-network', 'local-network-access']) {
    try {
      return (await navigator.permissions.query({ name: name as PermissionName })).state
    } catch {
      // Not a name this browser knows.
    }
  }
  return undefined
}

let looking: Promise<boolean> | undefined
let lookedAt = -Infinity

/**
 * Looks whether this device is at home. `press`: someone pressed a button for it, so the browser may
 * put its question.
 */
export function lookForHome({ press = false } = {}): Promise<boolean> {
  looking ??= look(press).finally(() => {
    looking = undefined
    lookedAt = performance.now()
  })
  return looking
}

async function look(press: boolean): Promise<boolean> {
  const { session } = useSession.getState()
  const settle = (place: Place, base?: string) => {
    const now = useAtHome.getState()
    if (now.place !== place || now.base !== base) useAtHome.setState({ place, base })
    if (place === 'home' || place === 'away') store(LAST_KEY, place)
    return place === 'home'
  }
  // Without https the page is at home already, or on someone's desk; and a proof can't be checked.
  if (!session || !isOwnServer(session.serverUrl) || !window.isSecureContext || location.protocol !== 'https:') return settle('off')
  const before = useAtHome.getState().place
  try {
    told ??= await ask()
    unasked = false
  } catch {
    unasked = true
    return settle(before === 'off' ? 'off' : 'away')
  }
  if (!told) return settle('off')
  const allowed = await permission()
  if (allowed === 'denied') return settle('blocked')
  if (allowed === 'prompt' && !press) return settle('ask')
  if (before === 'off') settle('looking')
  // While the browser asks, the answer waits for whoever reads it.
  const ms = allowed === 'prompt' ? 60_000 : LOOK_MS
  const find = async ({ addresses, key }: Told) => {
    const found = await Promise.all(addresses.map((base) => answers(base, key, ms)))
    return addresses[found.indexOf(true)]
  }
  let base = await find(told)
  if (!base) {
    // The server may have started anew, with another proof: asked once more.
    const again = await ask().catch(() => undefined)
    if (again && again.key !== told.key) base = await find((told = again))
  }
  if (base) return settle('home', base)
  return settle(allowed === 'prompt' && (await permission()) !== 'granted' ? ((await permission()) === 'denied' ? 'blocked' : 'ask') : 'away')
}

let checking: Promise<boolean> | undefined

/**
 * Whether the way at home still holds, asked when something there went wrong. If not, everything
 * takes the public address from now on (`useAtHome` says so to whoever listens).
 */
export function stillHome(): Promise<boolean> {
  const { place, base } = useAtHome.getState()
  if (place !== 'home' || !base || !told) return Promise.resolve(false)
  checking ??= answers(base, told.key, CHECK_MS)
    .then((ok) => {
      if (!ok && useAtHome.getState().base === base) useAtHome.setState({ place: 'away', base: undefined })
      return ok
    })
    .finally(() => (checking = undefined))
  return checking
}

/** The same with nothing wrong yet: one missed answer (the Wi-Fi busy) is asked for again. */
export async function heartbeat(): Promise<void> {
  const { place, base } = useAtHome.getState()
  if (place === 'home' && base && told && !(await answers(base, told.key, CHECK_MS))) await stillHome()
}

/** Whether films come over the home network just now. Waits for a look under way, if not for long, and for nothing else. */
export async function atHome(): Promise<boolean> {
  if (looking) {
    if (stored(LAST_KEY) === 'home') return looking
    const hurry = new Promise<boolean>((resolve) => setTimeout(() => resolve(useAtHome.getState().place === 'home'), HURRY_MS))
    return Promise.race([looking, hurry])
  }
  if (performance.now() - lookedAt > AGAIN_MS) void lookForHome()
  return useAtHome.getState().place === 'home'
}

/** What may take the short way: what the server hands out there (atHome.ts in apps/server). */
const FILMS = /^\/(?:jellyfin\/Videos\/|zontv\/preview\/)/i

/** A film's address by the way it takes now: at home the one there, else as it is. */
export function routed(url: string): string {
  const { place, base } = useAtHome.getState()
  if (place !== 'home' || !base) return url
  const at = new URL(url, location.href)
  return at.origin === location.origin && FILMS.test(at.pathname) ? base + at.href.slice(at.origin.length) : url
}

/** The way back: the film's own address in the app, whichever way it was fetched. */
export function unrouted(url: string): string {
  const base = told?.addresses.find((address) => url.startsWith(`${address}/`))
  return base ? location.origin + url.slice(base.length) : url
}

/** Asks Jellyfin at home, so it knows the device is there and sets no limits for one that's away; else as ever. */
export async function viaHome<T>(question: (api: Api) => Promise<T>): Promise<T> {
  const api = getApi()
  const { place, base } = useAtHome.getState()
  if (place !== 'home' || !base) return question(api)
  try {
    return await untilGone(question(clientFor(`${base}/jellyfin`, api.accessToken)))
  } catch (error) {
    // Answered, if with a no: the public address would say the same.
    if (statusOf(error)) throw error
    void stillHome()
    return question(api)
  }
}

/** Fails once the way at home is gone, rather than wait for an answer that can't come. */
function untilGone<T>(work: Promise<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setInterval(() => void stillHome(), CHECK_MS)
    const forget = useAtHome.subscribe((now) => now.place !== 'home' && reject(new Error('left home')))
    void work.then(resolve, reject).finally(() => {
      clearInterval(timer)
      forget()
    })
  })
}

/** `fetch` for what belongs to a film (subtitles, fonts): the short way, and the usual one where that fails. */
export async function fetchFilm(url: string, { signal }: { signal: AbortSignal }): Promise<Response> {
  const way = routed(url)
  if (way === url) return fetch(url, { signal })
  const stop = new AbortController()
  const abort = () => stop.abort()
  signal.addEventListener('abort', abort, { once: true })
  const forget = useAtHome.subscribe((now) => now.place !== 'home' && abort())
  try {
    return await fetch(way, { signal: stop.signal })
  } catch (error) {
    if (signal.aborted) throw error
    void stillHome()
    return await fetch(url, { signal })
  } finally {
    forget()
  }
}

/** Looks at the start, whenever someone signs in, the network changes or the page comes back, and now and then. */
export function followHome(): void {
  const again = () => {
    if (document.hidden) return
    if (useAtHome.getState().place === 'home') void heartbeat()
    else if (useAtHome.getState().place !== 'off' || unasked) void lookForHome()
  }
  void lookForHome()
  useSession.subscribe((now, before) => {
    if (now.session?.accessToken !== before.session?.accessToken) void (looking ?? Promise.resolve()).then(() => lookForHome())
  })
  document.addEventListener('visibilitychange', again)
  window.addEventListener('online', again)
  ;(navigator as Navigator & { connection?: EventTarget }).connection?.addEventListener?.('change', again)
  setInterval(again, AGAIN_MS)
}
