import type { IncomingMessage, ServerResponse } from 'node:http'
import type { DatabaseSync } from 'node:sqlite'
import { parseProfilePrefs, type ProfilePrefs } from '@zontv/core'
import { viewerOf } from './auth.ts'
import { database } from './catalog.ts'
import { clientFields, forwarded, headerWith } from './clientHeader.ts'
import { adminKey, config } from './config.ts'
import { admin } from './jellyfinAdmin.ts'

/**
 * ZonTV's settings on each profile (language, PIN, subtitle size, each show's tracks, the shows
 * out of "Continue watching": core's profilePrefs.ts says what's in them), kept by the server.
 * The apps read and write them where they always have, Jellyfin's display preferences under
 * ZonTV's name; the server answers that address itself now, from its own copy (taken from
 * Jellyfin the first time), and passes every change on to Jellyfin as well, so an app that asks
 * Jellyfin itself still finds them.
 */

export const PROFILE_PATH = /^\/DisplayPreferences\/zontv$/i

let db: DatabaseSync | undefined

async function open(): Promise<DatabaseSync> {
  if (db) return db
  db = await database()
  db.exec('CREATE TABLE IF NOT EXISTS profile_prefs (user TEXT PRIMARY KEY, json TEXT NOT NULL, updated TEXT NOT NULL)')
  return db
}

const stored = (user: string) => (db!.prepare('SELECT json FROM profile_prefs WHERE user = ?').get(user) as { json: string } | undefined)?.json
const store = (user: string, json: string) =>
  db!.prepare('INSERT INTO profile_prefs(user, json, updated) VALUES(?, ?, ?) ON CONFLICT(user) DO UPDATE SET json = excluded.json, updated = excluded.updated').run(user, json, new Date().toISOString())

function body(req: IncomingMessage): Promise<string> {
  return new Promise((ok, fail) => {
    let text = ''
    req.setEncoding('utf8')
    req.on('data', (chunk: string) => {
      text += chunk
      if (text.length > 1_000_000) req.destroy(new Error('too large'))
    })
    req.on('end', () => ok(text))
    req.on('error', fail)
  })
}

/** Jellyfin, asked at the same address with the app's own sign-in. */
function jellyfin(req: IncomingMessage, init: RequestInit = {}) {
  const headers: Record<string, string> = {}
  for (const name of ['authorization', 'x-emby-authorization', 'x-emby-token', 'content-type']) {
    const value = req.headers[name]
    if (typeof value === 'string') headers[name] = value
  }
  return fetch(new URL(req.url ?? '/', config.jellyfin), { ...init, method: req.method, headers, signal: AbortSignal.timeout(30_000) })
}

/**
 * The profile settings' address (its path without /jellyfin): answered here. False when it isn't
 * ours to answer (someone else's settings, or no sign-in): pass it on to Jellyfin, which says no.
 *
 * `ownAccount`: asked by an app on ZonTV's accounts (accounts.ts), where the PIN is the server's to
 * check: its hash stays here (four digits are found from it at once), and isn't changed here.
 */
export async function serveProfilePrefs(req: IncomingMessage, res: ServerResponse, ownAccount = false): Promise<boolean> {
  const who = await viewerOf(req)
  const asked = new URL(req.url ?? '/', 'http://x').searchParams.get('userId') ?? new URL(req.url ?? '/', 'http://x').searchParams.get('UserId')
  if (!who || (asked && asked.toLowerCase() !== who.userId.toLowerCase()) || (req.method !== 'GET' && req.method !== 'POST')) return false
  await open()
  if (req.method === 'GET') {
    let json = stored(who.userId)
    if (!json) {
      const answer = await jellyfin(req)
      if (!answer.ok) {
        res.statusCode = answer.status
        return (res.end(), true)
      }
      json = await answer.text()
      store(who.userId, json)
    }
    res.setHeader('Content-Type', 'application/json; charset=utf-8')
    res.setHeader('Cache-Control', 'private, no-store')
    res.end(ownAccount ? withPin(json, (pin) => (pin ? 'on' : '')) : json)
    return true
  }
  let text = await body(req)
  try {
    JSON.parse(text)
    // Written back whole: with the PIN as it is kept here, whatever the app sent for it.
    if (ownAccount) {
      const pin = pinIn(await kept(req, who.userId, tokenOf(req)))
      text = withPin(text, () => pin ?? '')
    }
  } catch {
    res.statusCode = 400
    return (res.end(), true)
  }
  // Jellyfin first: a change it refuses isn't kept here either.
  const answer = await jellyfin(req, { body: text })
  if (answer.ok) store(who.userId, text)
  res.statusCode = answer.status
  res.end()
  return true
}

/** A profile's ZonTV settings as the server keeps them (core's parse), or undefined where there are none. */
export async function profilePrefsOf(user: string): Promise<ProfilePrefs | undefined> {
  await open()
  let json = stored(user)
  if (!json && adminKey()) {
    // Not asked through the server yet: taken from Jellyfin as the profile's app would get them.
    const prefs = await admin<unknown>(`DisplayPreferences/zontv?userId=${user}&client=zontv`).catch(() => undefined)
    if (prefs) store(user, (json = JSON.stringify(prefs)))
  }
  return json ? parseProfilePrefs((JSON.parse(json) as { CustomPrefs?: Record<string, string> }).CustomPrefs ?? {}) : undefined
}

/* ── The PIN, for ZonTV's own accounts (accounts.ts) ──────────────────────────────────────── */

type Prefs = { CustomPrefs?: Record<string, string | null> | null }

const pinIn = (json: string): string | undefined => (JSON.parse(json) as Prefs).CustomPrefs?.pin || undefined

/** These settings with their PIN's hash changed to what `change` makes of it. */
function withPin(json: string, change: (pin: string | undefined) => string): string {
  const prefs = JSON.parse(json) as Prefs
  const pin = change(prefs.CustomPrefs?.pin || undefined)
  if (!pin && !prefs.CustomPrefs?.pin) return json
  return JSON.stringify({ ...prefs, CustomPrefs: { ...prefs.CustomPrefs, pin } })
}

const tokenOf = (req: IncomingMessage) => clientFields(req).Token ?? ''

/** A profile's settings as the server has them, else as Jellyfin has them for the profile's own key. Throws where neither can say. */
async function kept(req: IncomingMessage, user: string, token: string): Promise<string> {
  await open()
  const here = stored(user)
  if (here) return here
  const res = await fetch(new URL(`/DisplayPreferences/zontv?userId=${user}&client=zontv`, config.jellyfin), {
    headers: { ...forwarded(req), Authorization: headerWith(req, token) },
    signal: AbortSignal.timeout(10_000),
  })
  if (!res.ok) throw new Error(`profile settings: ${res.status}`)
  const json = await res.text()
  JSON.parse(json)
  store(user, json)
  return json
}

/**
 * The hash of a profile's PIN that ZonTV's apps share (core's pinHash), if it has one: apps that
 * aren't on ZonTV's accounts check it themselves. Throws where it can't be known.
 */
export const sharedPin = async (req: IncomingMessage, user: string, token: string): Promise<string | undefined> => pinIn(await kept(req, user, token))

/** Sets it, in Jellyfin first, then here; false where Jellyfin didn't take it. `''` for none. */
export async function writeSharedPin(req: IncomingMessage, user: string, token: string, hash: string): Promise<boolean> {
  const json = withPin(await kept(req, user, token), () => hash)
  const res = await fetch(new URL(`/DisplayPreferences/zontv?userId=${user}&client=zontv`, config.jellyfin), {
    method: 'POST',
    headers: { ...forwarded(req), 'Content-Type': 'application/json', Authorization: headerWith(req, token) },
    body: json,
    signal: AbortSignal.timeout(30_000),
  }).catch(() => undefined)
  if (!res?.ok) return false
  store(user, json)
  return true
}
