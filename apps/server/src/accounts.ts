import type { IncomingMessage, ServerResponse } from 'node:http'
import type { UserDto } from '@jellyfin/sdk/lib/generated-client/models'
import { pinHash } from '@zontv/core'
import { accountsDb, DEVICE_PREFIX, hashOf, newDeviceId, newKey, pinMatches, PROFILE_PREFIX, same, seal, slowPin, together, unseal } from './accountStore.ts'
import { clientFields, deviceName, forwarded, headerWith } from './clientHeader.ts'
import { config } from './config.ts'
import { addressOf, Tries } from './guessing.ts'
import { sharedPin, writeSharedPin } from './profiles.ts'

/*
 * ZonTV's own accounts (ZONTV_ACCOUNTS=on; docs/accounts.md). Passwords are still Jellyfin's, as
 * the family's other Jellyfin apps sign in with them, but a ZonTV app on these accounts never
 * holds a Jellyfin key:
 *
 * - A device signs in once and gets a device key (`ztvd_…`), which lists the profiles signed in on
 *   it and opens them.
 * - Opening a profile gives a profile key (`ztv_…`). That is what the app sends, where it sent a
 *   Jellyfin key before; the server swaps it for the Jellyfin key it keeps for that profile on that
 *   device (swap.ts), on the way to Jellyfin.
 * - A profile's PIN is checked here, with a limit on wrong tries; an admin's profile asks for its
 *   password every time.
 *
 * Apps opt in with the `X-ZonTV-Accounts` header on sign-in; one that doesn't know it signs in to
 * Jellyfin as before, on the same server.
 */

/** Wrong PINs before the profile waits on that device; each lock after that waits twice as long. */
const PIN_TRIES = 5
const PIN_WAIT_MS = 60_000
const PIN_WAIT_MOST_MS = 24 * 60 * 60_000
/** Wrong passwords in a quarter of an hour: for one name from one address, from one address, for one name. */
const SIGNIN_WINDOW_MS = 15 * 60_000
const byPair = new Tries(8, SIGNIN_WINDOW_MS)
const byAddress = new Tries(40, SIGNIN_WINDOW_MS)
const byName = new Tries(60, SIGNIN_WINDOW_MS)
/** Profile keys not used for this long are over; the device opens the profile anew. */
const GRANT_IDLE_MS = 90 * 24 * 60 * 60_000
/** A device not used for this long signs in again. */
const DEVICE_IDLE_MS = 400 * 24 * 60 * 60_000
/** Keys one profile has on one device at most (its tabs): the longest unused goes. */
const GRANTS_KEPT = 20

const MINUTE = 60_000

export const isProfileKey = (token: string | undefined): token is string => config.accounts && !!token?.startsWith(PROFILE_PREFIX)

/** Where a link's Jellyfin key is sealed for. */
const place = (device: string, person: string) => `${device}:${person}`

/* ── Who is asking ────────────────────────────────────────────────────────────────────────── */

export interface Profile {
  person: string
  name: string
  device: string
  /** The Jellyfin key this profile has on this device. */
  jellyfin: string
}

/** Profile keys looked up lately, by hash: every request carries one, and most come in bursts. */
const recent = new Map<string, { profile: Profile; until: number }>()

function forgetRecent(match: (p: Profile) => boolean) {
  for (const [key, hit] of recent) if (match(hit.profile)) recent.delete(key)
}

/** The profile a profile key opens, or undefined where it opens none (signed out, unknown). */
export async function profileOf(key: string): Promise<Profile | undefined> {
  const hash = hashOf(key)
  const now = Date.now()
  const hit = recent.get(hash)
  if (hit && hit.until > now) return hit.profile
  const d = await accountsDb()
  const row = d
    .prepare(
      `SELECT g.device, g.person, p.name, l.jellyfin FROM grants g
       JOIN links l ON l.device = g.device AND l.person = g.person
       JOIN people p ON p.id = g.person WHERE g.key_hash = ? AND g.used > ?`,
    )
    .get(hash, now - GRANT_IDLE_MS) as { device: string; person: string; name: string; jellyfin: string } | undefined
  const jellyfin = row && unseal(row.jellyfin, place(row.device, row.person))
  if (!row || !jellyfin) return undefined
  const profile = { person: row.person, name: row.name, device: row.device, jellyfin }
  for (const [k, r] of recent) if (r.until <= now) recent.delete(k)
  recent.set(hash, { profile, until: now + MINUTE })
  d.prepare('UPDATE grants SET used = ? WHERE key_hash = ?').run(now, hash)
  d.prepare('UPDATE links SET used = ? WHERE device = ? AND person = ?').run(now, row.device, row.person)
  d.prepare('UPDATE devices SET used = ? WHERE id = ?').run(now, row.device)
  return profile
}

async function deviceOf(req: IncomingMessage): Promise<string | undefined> {
  const key = String(req.headers['x-zontv-device'] ?? '')
  if (!key.startsWith(DEVICE_PREFIX)) return undefined
  const d = await accountsDb()
  const now = Date.now()
  const row = d.prepare('SELECT d.id FROM device_keys k JOIN devices d ON d.id = k.device WHERE k.key_hash = ? AND d.used > ?').get(hashOf(key), now - DEVICE_IDLE_MS) as { id: string } | undefined
  if (row) d.prepare('UPDATE devices SET used = ? WHERE id = ?').run(now, row.id)
  return row?.id
}

async function profileFromRequest(req: IncomingMessage): Promise<Profile | undefined> {
  const token = clientFields(req).Token
  return isProfileKey(token) ? profileOf(token) : undefined
}

/* ── Asking Jellyfin ──────────────────────────────────────────────────────────────────────── */

/**
 * Whom Jellyfin takes this key for, asked as the app would: the user; 'over' where it takes the key
 * no more; 'refused' where it does but not now or not from here; 'away' where it doesn't answer.
 */
export async function askWho(req: IncomingMessage, jellyfin: string): Promise<UserDto | 'over' | 'refused' | 'away'> {
  try {
    const res = await fetch(new URL('/Users/Me', config.jellyfin), {
      headers: { ...forwarded(req), Authorization: headerWith(req, jellyfin) },
      signal: AbortSignal.timeout(10_000),
    })
    if (res.status === 403) return 'refused'
    if (res.status === 401 || res.status === 400) return 'over'
    if (!res.ok) return 'away'
    return (await res.json()) as UserDto
  } catch {
    return 'away'
  }
}

/** What Jellyfin just said of a person, kept: their name, their picture, whether they're an admin now. */
export async function notePerson(user: UserDto): Promise<void> {
  const d = await accountsDb()
  d.prepare(
    `INSERT INTO people (id, name, admin, picture, seen) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT (id) DO UPDATE SET name = excluded.name, admin = excluded.admin, picture = excluded.picture, seen = excluded.seen`,
  ).run(user.Id!, user.Name ?? '', user.Policy?.IsAdministrator ? 1 : 0, user.PrimaryImageTag ?? null, Date.now())
}

/** Ends Jellyfin keys noted as over: now, and again later while Jellyfin doesn't answer. */
async function tellEnded(): Promise<void> {
  const d = await accountsDb()
  for (const row of d.prepare('SELECT jellyfin_hash, jellyfin FROM ended').all() as { jellyfin_hash: string; jellyfin: string }[]) {
    const token = unseal(row.jellyfin, 'ended')
    const status = token
      ? await fetch(new URL('/Sessions/Logout', config.jellyfin), {
          method: 'POST',
          headers: { Authorization: `MediaBrowser Client="ZonTV server", Device="ZonTV server", DeviceId="zontv-server", Version="0", Token="${token}"` },
          signal: AbortSignal.timeout(10_000),
        }).then(
          (r) => r.status,
          () => 0,
        )
      : 401
    // Told, or not taken any more anyway.
    if ((status >= 200 && status < 300) || status === 401) d.prepare('DELETE FROM ended WHERE jellyfin_hash = ?').run(row.jellyfin_hash)
  }
}

/* ── Sign-ins kept, and ended ─────────────────────────────────────────────────────────────── */

type Db = Awaited<ReturnType<typeof accountsDb>>

/** Ends sign-ins (all that match): their profile keys, and their Jellyfin keys. The devices stay while someone is on them. */
function endLinks(d: Db, links: { device: string; person: string; jellyfin: string; jellyfin_hash: string }[]) {
  for (const l of links) {
    d.prepare('DELETE FROM grants WHERE device = ? AND person = ?').run(l.device, l.person)
    d.prepare('DELETE FROM links WHERE device = ? AND person = ?').run(l.device, l.person)
    const token = unseal(l.jellyfin, place(l.device, l.person))
    if (token) d.prepare('INSERT OR IGNORE INTO ended (jellyfin_hash, jellyfin, at) VALUES (?, ?, ?)').run(l.jellyfin_hash, seal(token, 'ended'), Date.now())
    forgetRecent((p) => p.device === l.device && p.person === l.person)
  }
  d.exec('DELETE FROM devices WHERE id NOT IN (SELECT device FROM links); DELETE FROM device_keys WHERE device NOT IN (SELECT id FROM devices)')
}

const linksWhere = (d: Db, where: string, ...values: string[]) =>
  d.prepare(`SELECT device, person, jellyfin, jellyfin_hash FROM links WHERE ${where}`).all(...values) as { device: string; person: string; jellyfin: string; jellyfin_hash: string }[]

/** A new key for a profile on a device. */
function grant(d: Db, device: string, person: string): string {
  const key = newKey(PROFILE_PREFIX)
  const now = Date.now()
  d.prepare('INSERT INTO grants (key_hash, device, person, created, used) VALUES (?, ?, ?, ?, ?)').run(hashOf(key), device, person, now, now)
  const over = d.prepare('SELECT key_hash FROM grants WHERE device = ? AND person = ? ORDER BY used DESC, created DESC LIMIT -1 OFFSET ?').all(device, person, GRANTS_KEPT) as { key_hash: string }[]
  for (const { key_hash } of over) {
    d.prepare('DELETE FROM grants WHERE key_hash = ?').run(key_hash)
    recent.delete(key_hash)
  }
  return key
}

/** A Jellyfin sign-in's answer (AuthenticationResult), the part looked at. */
interface JellyfinSignIn {
  AccessToken: string
  User: UserDto & { Id: string }
  [key: string]: unknown
}

/**
 * Keeps a Jellyfin sign-in on the server and answers it in ZonTV's keys: the same shape the app
 * had from Jellyfin, AccessToken a profile key (none with `open: false`), and DeviceKey where the
 * device is new here.
 */
async function adopt(signIn: JellyfinSignIn, req: IncomingMessage, open = true): Promise<Omit<JellyfinSignIn, 'AccessToken'> & { AccessToken?: string; DeviceKey?: string }> {
  await notePerson(signIn.User)
  const asked = await deviceOf(req)
  const d = await accountsDb()
  const person = signIn.User.Id
  const jellyfinHash = hashOf(signIn.AccessToken)
  const answer = together(d, () => {
    const now = Date.now()
    // The same Jellyfin sign-in moved in before, its answer lost on the way or another tab's:
    // the device it is on already, unless this one says it is another.
    const known = d.prepare('SELECT device FROM links WHERE jellyfin_hash = ?').get(jellyfinHash) as { device: string } | undefined
    const device = asked ?? known?.device ?? newDeviceId()
    let deviceKey: string | undefined
    if (!asked) {
      deviceKey = newKey(DEVICE_PREFIX)
      if (!known) d.prepare('INSERT INTO devices (id, name, created, used) VALUES (?, ?, ?, ?)').run(device, deviceName(req).slice(0, 80), now, now)
      d.prepare('INSERT INTO device_keys (key_hash, device, created) VALUES (?, ?, ?)').run(hashOf(deviceKey), device, now)
    }
    if (known && known.device !== device) {
      d.prepare('DELETE FROM grants WHERE device = ? AND person = ?').run(known.device, person)
      d.prepare('DELETE FROM links WHERE jellyfin_hash = ?').run(jellyfinHash)
    }
    // A new sign-in of the same profile on the same device takes the place of the old one, whose
    // Jellyfin key ends. Its open tabs go on with the new one.
    const [old] = linksWhere(d, 'device = ? AND person = ?', device, person)
    if (old && old.jellyfin_hash !== jellyfinHash) {
      const before = unseal(old.jellyfin, place(device, person))
      if (before) d.prepare('INSERT OR IGNORE INTO ended (jellyfin_hash, jellyfin, at) VALUES (?, ?, ?)').run(old.jellyfin_hash, seal(before, 'ended'), now)
    }
    // Signed in anew: its password was right, and wrong PINs are forgiven.
    d.prepare(
      `INSERT INTO links (device, person, jellyfin, jellyfin_hash, created, used) VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT (device, person) DO UPDATE SET jellyfin = excluded.jellyfin, jellyfin_hash = excluded.jellyfin_hash, created = excluded.created, used = excluded.used,
         pin_fails = 0, pin_locks = 0, pin_wait_until = 0`,
    ).run(device, person, seal(signIn.AccessToken, place(device, person)), jellyfinHash, now, now)
    d.prepare('DELETE FROM ended WHERE jellyfin_hash = ?').run(jellyfinHash)
    d.exec('DELETE FROM devices WHERE id NOT IN (SELECT device FROM links); DELETE FROM device_keys WHERE device NOT IN (SELECT id FROM devices)')
    return { key: open ? grant(d, device, person) : undefined, deviceKey }
  })
  forgetRecent((p) => p.person === person)
  void tellEnded()
  const { AccessToken: _, ...rest } = signIn
  return { ...rest, ...(answer.key ? { AccessToken: answer.key } : {}), ...(answer.deviceKey ? { DeviceKey: answer.deviceKey } : {}) }
}

/* ── Signing in ───────────────────────────────────────────────────────────────────────────── */

class TooLong extends Error {}

async function bodyOf(req: IncomingMessage): Promise<string> {
  const parts: Buffer[] = []
  let size = 0
  for await (const chunk of req) {
    const part = Buffer.from(chunk as Uint8Array)
    size += part.length
    if (size > 16_384) throw new TooLong('too long')
    parts.push(part)
  }
  return Buffer.concat(parts).toString('utf8')
}

/** The body as an object, or undefined where it isn't one. */
async function jsonOf(req: IncomingMessage): Promise<Record<string, unknown> | undefined> {
  const text = await bodyOf(req)
  try {
    const value: unknown = JSON.parse(text || '{}')
    return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : undefined
  } catch {
    return undefined
  }
}

function send(res: ServerResponse, status: number, body?: unknown) {
  res.statusCode = status
  res.setHeader('Cache-Control', 'no-store')
  if (body === undefined) return void res.end()
  res.setHeader('Content-Type', 'application/json')
  res.end(JSON.stringify(body))
}

const later = (res: ServerResponse, waitMs: number) => {
  res.setHeader('Retry-After', String(Math.ceil(waitMs / 1000)))
  send(res, 429, { waitMs })
}

/**
 * Jellyfin's sign-ins, by password and by Quick Connect, taken here for an app that uses ZonTV's
 * accounts (`X-ZonTV-Accounts: 1`): Jellyfin checks, the server keeps its key, the app gets ZonTV's.
 * True where it answered; false leaves the request to Jellyfin as it was.
 */
export async function serveSignIn(req: IncomingMessage, res: ServerResponse, path: string): Promise<boolean> {
  if (!config.accounts || req.headers['x-zontv-accounts'] !== '1' || req.method !== 'POST') return false
  const byPassword = /^\/Users\/AuthenticateByName$/i.test(path)
  if (!byPassword && !/^\/Users\/AuthenticateWithQuickConnect$/i.test(path)) return false
  const asked = await jsonOf(req).catch((err: unknown) => (err instanceof TooLong ? undefined : Promise.reject(err)))
  if (!asked) return (send(res, 400), true)
  const address = addressOf(req)
  const username = Object.entries(asked).find(([field]) => field.toLowerCase() === 'username')?.[1]
  const name = (typeof username === 'string' ? username : '').trim().toLowerCase().slice(0, 200)
  const counts: [Tries, string][] = byPassword ? [[byPair, `${address} ${name}`], [byAddress, address], [byName, name]] : [[byAddress, address]]
  const waitMs = Math.max(...counts.map(([tries, who]) => tries.waitMs(who)))
  if (waitMs) return (later(res, waitMs), true)
  for (const [tries, who] of counts) tries.count(who)
  const takeBack = () => counts.forEach(([tries, who]) => tries.takeBack(who))

  let answer: Response
  try {
    answer = await fetch(new URL(byPassword ? '/Users/AuthenticateByName' : '/Users/AuthenticateWithQuickConnect', config.jellyfin), {
      method: 'POST',
      headers: { ...forwarded(req), 'Content-Type': 'application/json', Authorization: headerWith(req) },
      body: JSON.stringify(asked),
      signal: AbortSignal.timeout(20_000),
    })
  } catch {
    takeBack()
    return (send(res, 502), true)
  }
  const signIn = answer.ok ? ((await answer.json().catch(() => undefined)) as JellyfinSignIn | undefined) : undefined
  if (!signIn?.AccessToken || !signIn.User?.Id) {
    // Only a wrong password (or a locked account) counts, not a Jellyfin that is starting up.
    if (answer.ok || answer.status >= 500) takeBack()
    return (send(res, answer.ok ? 502 : answer.status), true)
  }
  takeBack()
  if (byPassword) byPair.clear(`${address} ${name}`)
  send(res, 200, await adopt(signIn, req))
  return true
}

/* ── /zontv/account/* ─────────────────────────────────────────────────────────────────────── */

interface LinkRow {
  person: string
  jellyfin: string
  pin_fails: number
  pin_locks: number
  pin_wait_until: number
}

const linkOf = (d: Db, device: string, person: string) =>
  d.prepare('SELECT person, jellyfin, pin_fails, pin_locks, pin_wait_until FROM links WHERE device = ? AND person = ?').get(device, person) as LinkRow | undefined

const personOf = (d: Db, id: string) =>
  d.prepare('SELECT id, name, admin, picture, pin, pin_was FROM people WHERE id = ?').get(id) as { id: string; name: string; admin: number; picture: string | null; pin: string | null; pin_was: string | null }

/**
 * The device's profiles: who is signed in on it, whether each opens at once, with a PIN or with its
 * password (an admin's, and one whose sign-in Jellyfin has ended).
 */
async function serveProfiles(req: IncomingMessage, res: ServerResponse) {
  const device = await deviceOf(req)
  if (!device) return send(res, 401)
  const d = await accountsDb()
  const profiles = await Promise.all(
    linksWhere(d, 'device = ?', device).map(async ({ person, jellyfin }) => {
      const token = unseal(jellyfin, place(device, person))
      const now = token ? await askWho(req, token) : 'over'
      if (typeof now === 'object') await notePerson(now)
      // Not known (Jellyfin away, nothing kept): asked for, and opening says what is the matter.
      const pin = token && now !== 'over' ? await sharedPin(req, person, token).then((p) => !!p, () => true) : false
      const p = personOf(d, person)
      return { id: p.id, name: p.name, picture: p.picture ?? undefined, admin: !!p.admin, pin: !p.admin && pin, ready: now !== 'over' }
    }),
  )
  send(res, 200, { profiles: profiles.sort((a, b) => a.name.localeCompare(b.name)) })
}

/**
 * Opens a profile signed in on this device: with its PIN where it has one, at once where not. An
 * admin's isn't opened here: it signs in with its password each time.
 */
async function serveOpen(req: IncomingMessage, res: ServerResponse) {
  const device = await deviceOf(req)
  if (!device) return send(res, 401, { needs: 'signIn' })
  const asked = await jsonOf(req)
  if (!asked || typeof asked.profile !== 'string') return send(res, 400)
  const d = await accountsDb()
  const person = asked.profile
  const found = linkOf(d, device, person)
  if (!found) return send(res, 404)
  const token = unseal(found.jellyfin, place(device, person))
  const user = token ? await askWho(req, token) : 'over'
  if (!token || user === 'over') return send(res, 403, { needs: 'password' })
  if (user === 'refused') return send(res, 403, { needs: 'nothing' })
  if (user === 'away') return send(res, 503)
  await notePerson(user)
  if (user.Policy?.IsAdministrator) return send(res, 403, { needs: 'password' })
  // Not known whether it has a PIN: then it doesn't open.
  let shared: string | undefined
  try {
    shared = await sharedPin(req, person, token)
  } catch {
    return send(res, 503)
  }
  if (shared) {
    const pin = asked.pin
    if (pin === undefined || pin === null || pin === '') return send(res, 403, { needs: 'pin' })
    // From here to where the try is counted nothing waits: of many sent at once, five are looked at.
    const link = linkOf(d, device, person)
    if (!link) return send(res, 404)
    const now = Date.now()
    if (link.pin_wait_until > now) return later(res, link.pin_wait_until - now)
    const last = link.pin_fails + 1 >= PIN_TRIES
    const waitMs = last ? Math.min(PIN_WAIT_MS * 2 ** Math.min(link.pin_locks, 20), PIN_WAIT_MOST_MS) : 0
    const set = d.prepare('UPDATE links SET pin_fails = ?, pin_locks = ?, pin_wait_until = ? WHERE device = ? AND person = ?')
    set.run(last ? 0 : link.pin_fails + 1, link.pin_locks + (last ? 1 : 0), last ? now + waitMs : 0, device, person)
    const { pin: kept, pin_was: was } = personOf(d, person)
    const right = typeof pin === 'string' && /^\d{4}$/.test(pin) && (kept && was && same(was, shared) ? await pinMatches(kept, pin) : same(pinHash(person, pin), shared))
    if (!right) return send(res, 403, { needs: 'pin', triesLeft: last ? 0 : PIN_TRIES - link.pin_fails - 1, ...(last ? { waitMs } : {}) })
    // Right. Of the locks only one is forgiven: someone guessing between a parent's visits gets no fresh start from them.
    set.run(0, Math.max(0, link.pin_locks - 1), 0, device, person)
    if (!kept || was !== shared) d.prepare('UPDATE people SET pin = ?, pin_was = ? WHERE id = ?').run(await slowPin(pin), shared, person)
  }
  // Signed out meanwhile: no key for what is over.
  if (!linkOf(d, device, person)) return send(res, 404)
  send(res, 200, { AccessToken: grant(d, device, person), User: user })
}

/** The profile's PIN, set or taken off by the profile itself (not an admin's: it has its password). */
async function servePin(req: IncomingMessage, res: ServerResponse) {
  const profile = await profileFromRequest(req)
  if (!profile) return send(res, 401)
  const asked = await jsonOf(req)
  if (!asked || !(asked.pin === null || (typeof asked.pin === 'string' && /^\d{4}$/.test(asked.pin)))) return send(res, 400)
  const d = await accountsDb()
  if (personOf(d, profile.person).admin) return send(res, 403)
  const shared = asked.pin ? pinHash(profile.person, asked.pin) : ''
  // Where the other apps look first: a PIN they don't know of would be no PIN there.
  if (!(await writeSharedPin(req, profile.person, profile.jellyfin, shared))) return send(res, 502)
  d.prepare('UPDATE people SET pin = ?, pin_was = ? WHERE id = ?').run(asked.pin ? await slowPin(asked.pin) : null, shared || null, profile.person)
  d.prepare('UPDATE links SET pin_fails = 0, pin_locks = 0, pin_wait_until = 0 WHERE person = ?').run(profile.person)
  send(res, 204)
}

/** Puts a profile down without signing it out: this one key of it ends (the app goes on to another profile). */
async function serveClose(req: IncomingMessage, res: ServerResponse) {
  const token = clientFields(req).Token
  if (!isProfileKey(token)) return send(res, 401)
  const d = await accountsDb()
  d.prepare('DELETE FROM grants WHERE key_hash = ?').run(hashOf(token))
  recent.delete(hashOf(token))
  send(res, 204)
}

/** Signs a profile out of this device, all its keys here and its Jellyfin key with them. The device's other profiles stay. */
export async function serveSignOut(req: IncomingMessage, res: ServerResponse) {
  const profile = await profileFromRequest(req)
  if (!profile) return send(res, 401)
  const d = await accountsDb()
  together(d, () => endLinks(d, linksWhere(d, 'device = ? AND person = ?', profile.device, profile.person)))
  await tellEnded()
  send(res, 204)
}

/** Takes a profile off this device without opening it ("Manage profiles"): asked with the device's key. */
async function serveRemove(req: IncomingMessage, res: ServerResponse) {
  const device = await deviceOf(req)
  if (!device) return send(res, 401)
  const asked = await jsonOf(req)
  if (!asked || typeof asked.profile !== 'string') return send(res, 400)
  const d = await accountsDb()
  const links = linksWhere(d, 'device = ? AND person = ?', device, asked.profile)
  if (!links.length) return send(res, 404)
  together(d, () => endLinks(d, links))
  await tellEnded()
  send(res, 204)
}

/** The devices this profile is signed in on; for an admin every device, and who is on it. */
async function serveDevices(req: IncomingMessage, res: ServerResponse) {
  const profile = await profileFromRequest(req)
  if (!profile) return send(res, 401)
  const d = await accountsDb()
  const admin = !!personOf(d, profile.person).admin
  const rows = d
    .prepare(
      `SELECT d.id, d.name, l.created, l.used, l.person, p.name AS who FROM links l JOIN devices d ON d.id = l.device JOIN people p ON p.id = l.person
       ${admin ? '' : 'WHERE l.person = ?'} ORDER BY l.used DESC`,
    )
    .all(...(admin ? [] : [profile.person])) as { id: string; name: string; created: number; used: number; person: string; who: string }[]
  const devices = new Map<string, { id: string; name: string; since: number; used: number; here: boolean; profiles: string[] }>()
  for (const r of rows) {
    const one = devices.get(r.id) ?? { id: r.id, name: r.name, since: r.created, used: r.used, here: r.id === profile.device, profiles: [] }
    one.since = Math.min(one.since, r.created)
    one.profiles.push(r.who)
    devices.set(r.id, one)
  }
  send(res, 200, { devices: [...devices.values()] })
}

/** Signs a device out from elsewhere: this profile there; an admin, everyone there. */
async function serveDeviceEnd(req: IncomingMessage, res: ServerResponse) {
  const profile = await profileFromRequest(req)
  if (!profile) return send(res, 401)
  const asked = await jsonOf(req)
  if (!asked || typeof asked.device !== 'string') return send(res, 400)
  const d = await accountsDb()
  const links = personOf(d, profile.person).admin ? linksWhere(d, 'device = ?', asked.device) : linksWhere(d, 'device = ? AND person = ?', asked.device, profile.person)
  if (!links.length) return send(res, 404)
  together(d, () => endLinks(d, links))
  await tellEnded()
  send(res, 204)
}

/**
 * An app signed in before ZonTV's accounts: its Jellyfin key for ZonTV's, so nobody signs in
 * again. The key must still work; the app forgets it after. Asked twice (the answer lost, a second
 * tab), it is the same device. `open: false`: kept for the device only, without a key to use now.
 */
async function serveMoveIn(req: IncomingMessage, res: ServerResponse) {
  const token = clientFields(req).Token
  if (!token || token.startsWith(PROFILE_PREFIX) || token.startsWith(DEVICE_PREFIX)) return send(res, 400)
  const asked = await jsonOf(req)
  if (!asked) return send(res, 400)
  const address = addressOf(req)
  const waitMs = byAddress.waitMs(address)
  if (waitMs) return later(res, waitMs)
  const user = await askWho(req, token)
  if (user === 'away') return send(res, 503)
  if (user === 'refused') return send(res, 403)
  if (user === 'over' || !user.Id) {
    byAddress.count(address)
    return send(res, 401)
  }
  send(res, 200, await adopt({ AccessToken: token, User: { ...user, Id: user.Id } }, req, asked.open !== false))
}

const ROUTES: Record<string, (req: IncomingMessage, res: ServerResponse) => Promise<void>> = {
  'GET profiles': serveProfiles,
  'POST open': serveOpen,
  'POST close': serveClose,
  'POST pin': servePin,
  'POST signout': serveSignOut,
  'POST remove': serveRemove,
  'GET devices': serveDevices,
  'POST devices/end': serveDeviceEnd,
  'POST move-in': serveMoveIn,
}

/** /zontv/account/… (its path after that). */
export async function serveAccount(req: IncomingMessage, res: ServerResponse, name: string): Promise<void> {
  const route = Object.hasOwn(ROUTES, `${req.method} ${name}`) ? ROUTES[`${req.method} ${name}`] : undefined
  if (!route) return send(res, 404)
  try {
    await route(req, res)
  } catch (err) {
    if (!(err instanceof TooLong)) console.error('account:', (err as Error).message)
    if (!res.headersSent) send(res, err instanceof TooLong ? 413 : 500)
    else res.end()
  }
}

/** What is long unused goes, and Jellyfin is told of sign-ins that ended while it was away. */
export function keepAccounts(): void {
  if (!config.accounts) return
  const look = async () => {
    const d = await accountsDb()
    const now = Date.now()
    d.prepare('DELETE FROM grants WHERE used < ?').run(now - GRANT_IDLE_MS)
    const idle = d.prepare('SELECT l.device, l.person, l.jellyfin, l.jellyfin_hash FROM links l JOIN devices d ON d.id = l.device WHERE d.used < ?').all(now - DEVICE_IDLE_MS)
    together(d, () => endLinks(d, idle as Parameters<typeof endLinks>[1]))
    await tellEnded()
  }
  const run = () => void look().catch((err: Error) => console.error('account:', err.message))
  run()
  setInterval(run, 10 * MINUTE).unref()
}
