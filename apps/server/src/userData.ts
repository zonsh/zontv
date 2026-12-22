import type { IncomingMessage } from 'node:http'
import type { DatabaseSync } from 'node:sqlite'
import type { BaseItemDto, UserItemDataDto } from '@jellyfin/sdk/lib/generated-client/models'
import { knownViewer, viewerOf } from './auth.ts'
import { database, kindOf, partsOf } from './catalog.ts'
import { adminKey } from './config.ts'
import { admin } from './jellyfinAdmin.ts'

/**
 * ZonTV's own record of what each profile watched: how far, watched or not, how often, when, and
 * what's on their list. Jellyfin keeps it too, and is still where it's written: the apps write to
 * Jellyfin through the server, as before, and the server takes the change in right after. What
 * the other apps (Jellyfin's own) change, it picks up by looking: what each profile played
 * lately every few minutes, everything every hour.
 *
 * Read from here, not Jellyfin: the cards' watched marks and progress on Home.
 */

const RECENT_MS = 5 * 60_000
const EVERYTHING_MS = 60 * 60_000

let db: DatabaseSync | undefined
const users = new Set<string>()

async function open(): Promise<DatabaseSync> {
  if (db) return db
  db = await database()
  db.exec(`
    CREATE TABLE IF NOT EXISTS user_data (
      user TEXT NOT NULL,
      item TEXT NOT NULL,
      position INTEGER NOT NULL DEFAULT 0,
      played INTEGER NOT NULL DEFAULT 0,
      favorite INTEGER NOT NULL DEFAULT 0,
      last_played TEXT,
      json TEXT NOT NULL,
      PRIMARY KEY (user, item)
    );
    CREATE INDEX IF NOT EXISTS user_data_last ON user_data(user, last_played);
  `)
  for (const r of db.prepare('SELECT DISTINCT user FROM user_data').all() as { user: string }[]) users.add(r.user)
  return db
}

/** Nothing to keep: never started, not watched, not on the list. */
const blank = (d: Partial<UserItemDataDto>) => !d.PlaybackPositionTicks && !d.Played && !d.IsFavorite && !d.PlayCount && !d.LastPlayedDate

function keep(user: string, items: { Id?: string | null; UserData?: Partial<UserItemDataDto> | null }[]) {
  const put = db!.prepare(
    'INSERT INTO user_data(user, item, position, played, favorite, last_played, json) VALUES(?, ?, ?, ?, ?, ?, ?) ON CONFLICT(user, item) DO UPDATE SET position = excluded.position, played = excluded.played, favorite = excluded.favorite, last_played = excluded.last_played, json = excluded.json',
  )
  const drop = db!.prepare('DELETE FROM user_data WHERE user = ? AND item = ?')
  db!.exec('BEGIN')
  try {
    for (const { Id, UserData: d } of items) {
      if (!Id || !d) continue
      if (blank(d)) drop.run(user, Id)
      else {
        put.run(user, Id, d.PlaybackPositionTicks ?? 0, d.Played ? 1 : 0, d.IsFavorite ? 1 : 0, d.LastPlayedDate ?? null, JSON.stringify(d))
      }
    }
    db!.exec('COMMIT')
  } catch (err) {
    db!.exec('ROLLBACK')
    throw err
  }
  users.add(user)
}

type Items = { Items?: BaseItemDto[] }
const LEAN = { Recursive: 'true', Fields: '', EnableImages: 'false', EnableTotalRecordCount: 'false' }

/**
 * A position only where Jellyfin's resume list would see one. Jellyfin keeps a title's marks
 * under several keys (its own id, older TMDB and IMDb ones); a title's page reads any of them, its
 * resume list only the title's own. A title taken out of Continue watching (its position set back
 * to 0 under its own key) would otherwise come back with an old key's position.
 */
function onlyResumable(items: BaseItemDto[], resumable: Set<string | null | undefined>): BaseItemDto[] {
  return items.map((i) =>
    i.UserData?.PlaybackPositionTicks && !resumable.has(i.Id) ? { ...i, UserData: { ...i.UserData, PlaybackPositionTicks: 0 } } : i,
  )
}

/** These, with a position only where Jellyfin's resume list would see one (one more request). */
async function withTrueProgress(user: string, items: BaseItemDto[]): Promise<BaseItemDto[]> {
  const started = items.filter((i) => i.UserData?.PlaybackPositionTicks).map((i) => i.Id ?? '')
  if (!started.length) return items
  const { Items } = await admin<Items>(`Items?${new URLSearchParams({ ...LEAN, userId: user, Ids: started.join(','), Filters: 'IsResumable' })}`)
  return onlyResumable(items, new Set((Items ?? []).map((i) => i.Id)))
}

/** Everything of one profile's, anew: what's watched, started, opened, or on the list. */
async function importUser(user: string): Promise<number> {
  const ask = (q: Record<string, string>) => admin<Items>(`Items?${new URLSearchParams({ ...LEAN, userId: user, ...q })}`, 120_000).then((r) => r.Items ?? [])
  const types = 'Movie,Series,Season,Episode'
  const [played, started, listed, opened] = await Promise.all([
    ask({ IncludeItemTypes: types, Filters: 'IsPlayed' }),
    ask({ IncludeItemTypes: types, Filters: 'IsResumable' }),
    ask({ IsFavorite: 'true' }),
    // Opened, but left too early to count as started: Jellyfin still notes when (Continue watching does too).
    ask({ IncludeItemTypes: 'Movie,Episode', Filters: 'IsUnplayed', SortBy: 'DatePlayed', SortOrder: 'Descending', Limit: '500' }).then((items) =>
      items.filter((i) => i.UserData?.LastPlayedDate),
    ),
  ])
  const resumable = new Set(started.map((i) => i.Id))
  const all = new Map(onlyResumable([...played, ...started, ...listed, ...opened], resumable).map((i) => [i.Id, i]))
  // What isn't in any of these is blank now: gone from ours.
  const now = new Set(all.keys())
  const stale = (db!.prepare('SELECT item FROM user_data WHERE user = ?').all(user) as { item: string }[]).filter((r) => !now.has(r.item))
  keep(user, [...all.values(), ...stale.map((r) => ({ Id: r.item, UserData: {} }))])
  return all.size
}

/** What one profile played lately, as Jellyfin has it now, with their shows and seasons. */
async function recentOf(user: string) {
  const asked = await admin<Items>(`Items?${new URLSearchParams({ ...LEAN, userId: user, IncludeItemTypes: 'Movie,Episode', SortBy: 'DatePlayed', SortOrder: 'Descending', Limit: '30' })}`)
  const Items = await withTrueProgress(user, asked.Items ?? [])
  // Only what changed since we last looked needs its show and season asked about.
  const get = db!.prepare('SELECT json FROM user_data WHERE user = ? AND item = ?')
  const changed = Items.filter((i) => (get.get(user, i.Id ?? '') as { json: string } | undefined)?.json !== JSON.stringify(i.UserData))
  keep(user, Items)
  const parents = changed.flatMap((i) => [i.SeriesId, i.SeasonId]).filter((id): id is string => !!id)
  if (parents.length) await refresh(user, [...new Set(parents)], { expand: false })
}

/**
 * These, as Jellyfin has them now for this profile, and (expand) what follows from them: a show's
 * or a season's episodes (marked all at once), an episode's season and show (theirs follows).
 */
async function refresh(user: string, ids: string[], { expand = true } = {}) {
  const all = new Set(ids)
  for (const id of expand ? ids : []) {
    const kind = kindOf(id)
    if (kind?.type === 'Series' || kind?.type === 'Season') for (const part of partsOf(id)) all.add(part)
    if (kind?.series) all.add(kind.series)
    if (kind?.season) all.add(kind.season)
  }
  const list = [...all]
  for (let i = 0; i < list.length; i += 100) {
    const { Items } = await admin<Items>(`Items?${new URLSearchParams({ Ids: list.slice(i, i + 100).join(','), userId: user, Fields: '', EnableImages: 'false', EnableTotalRecordCount: 'false' })}`)
    keep(user, await withTrueProgress(user, Items ?? []))
  }
}

/** Each profile's changes being taken in: what's read of theirs waits for them. */
const pending = new Map<string, Promise<unknown>>()

function now(user: string, job: () => Promise<unknown>) {
  const run = (pending.get(user) ?? Promise.resolve())
    .catch(() => {})
    .then(job)
    .catch((err: Error) => console.error('user data:', err.message))
  pending.set(user, run)
  void run.finally(() => pending.get(user) === run && pending.delete(user))
}

/**
 * Before reading a profile's record: its changes just passed on, taken in (an app asks again right
 * after marking something watched, and must see it). At most a few seconds.
 */
export async function settled(user: string): Promise<void> {
  const run = pending.get(user)
  if (run) await Promise.race([run, new Promise((ok) => setTimeout(ok, 3000))])
}

const later = new Map<string, NodeJS.Timeout>()
/** Once, a little later: playback reports every few seconds; one look after them is enough. */
function soon(key: string, ms: number, job: () => Promise<unknown>) {
  clearTimeout(later.get(key))
  later.set(
    key,
    setTimeout(() => {
      later.delete(key)
      job().catch((err: Error) => console.error('user data:', err.message))
    }, ms),
  )
}

const ITEM = /\/(?:Users\/[0-9a-f]{32}\/)?(?:User)?(?:PlayedItems|FavoriteItems|Items\/(?=[0-9a-f]{32}\/UserData))\/?([0-9a-f]{32})/i
const PLAYING = /^\/Sessions\/Playing(\/Progress|\/Stopped)?$/i

/**
 * A write the server passed on to Jellyfin, done: what it changed, taken in. Called with the
 * request as Jellyfin got it (its path without /jellyfin).
 */
export function passedOn(req: IncomingMessage, status: number) {
  if (!db || req.method === 'GET' || req.method === 'HEAD' || status >= 300) return
  const path = (req.url ?? '').split('?')[0] ?? ''
  const item = path.match(ITEM)?.[1]
  const playing = path.match(PLAYING)
  if (!item && !playing) return
  const stopped = playing && playing[1]?.toLowerCase() === '/stopped'
  const take = (user: string) => {
    if (item) now(user, () => refresh(user, [item]))
    else if (stopped) now(user, () => recentOf(user))
    // While playing, every few seconds: one look a while after is enough.
    else soon(`${user}:playing`, 20_000, () => recentOf(user))
  }
  // Known at once in all but the rarest case (the app asked something a moment ago): then what
  // it reads next waits for this.
  const user = knownViewer(req)
  if (user) return take(user)
  void viewerOf(req).then((who) => who && take(who.userId))
}

/** Everything one profile has a mark on (watched, started, listed), by item id; undefined before it's in. */
export function recordOf(user: string): Map<string, UserItemDataDto> | undefined {
  if (!db || !users.has(user)) return undefined
  const rows = db.prepare('SELECT item, json FROM user_data WHERE user = ?').all(user) as { item: string; json: string }[]
  return new Map(rows.map((r) => [r.item, JSON.parse(r.json) as UserItemDataDto]))
}

/** One profile's record of these titles, as the cards show it. */
export function userDataOf(user: string, ids: string[]): Map<string, UserItemDataDto> | undefined {
  if (!db || !users.has(user)) return undefined
  const out = new Map<string, UserItemDataDto>()
  const get = db.prepare('SELECT json FROM user_data WHERE user = ? AND item = ?')
  for (const id of ids) {
    const row = get.get(user, id) as { json: string } | undefined
    out.set(id, row ? (JSON.parse(row.json) as UserItemDataDto) : { Key: id, ItemId: id, PlaybackPositionTicks: 0, PlayCount: 0, IsFavorite: false, Played: false })
  }
  return out
}

async function everyone(job: (user: string) => Promise<unknown>) {
  const list = await admin<{ Id: string }[]>('Users')
  for (const { Id } of list) await job(Id).catch((err: Error) => console.error('user data:', err.message))
}

/** The record kept: everyone's taken in at start, then looked at on a timer. Jellyfin away: later. */
export async function keepUserData(): Promise<void> {
  if (!adminKey()) return
  await open()
  const said = (err: Error) => console.error('user data:', err.message)
  const started = Date.now()
  let n = 0
  const first = async (): Promise<void> => {
    try {
      await everyone(async (u) => (n += await importUser(u)))
      console.log(`user data: ${users.size} profiles, ${n} titles in ${Math.round((Date.now() - started) / 1000)}s`)
    } catch (err) {
      said(err as Error)
      setTimeout(() => void first(), 30_000).unref()
    }
  }
  await first()
  setInterval(() => void everyone(recentOf).catch(said), RECENT_MS).unref()
  setInterval(() => void everyone(importUser).catch(said), EVERYTHING_MS).unref()
}
