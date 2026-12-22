import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import type { DatabaseSync } from 'node:sqlite'
import type { BaseItemDto } from '@jellyfin/sdk/lib/generated-client/models'
import type { Viewer } from './auth.ts'
import { adminKey, config } from './config.ts'
import { admin } from './jellyfinAdmin.ts'
import { libraryReady, onDisk } from './library.ts'

/**
 * ZonTV's own catalogue: every film, show, season and episode of the Jellyfin library, kept in a
 * small database beside the server and brought up to date from Jellyfin (what changed every few
 * minutes, what's gone every hour). What a profile may see stays
 * Jellyfin's to say (its libraries and age limits): visibleTitles asks it, in one lean list.
 *
 * The first step away from asking Jellyfin everything: the search reads from here.
 */

const CHANGES_MS = 5 * 60_000
const GONE_MS = 60 * 60_000
const PAGE = 1000
/** Raised when TITLE_FIELDS or PART_FIELDS change: a catalogue kept with fewer is fetched anew once. */
const FIELDS_VERSION = '3'
const TITLE_FIELDS = 'Path,Overview,Genres,People,ProviderIds,OriginalTitle,Studios,Tags,Taglines,PremiereDate,ProductionYear,OfficialRating,CommunityRating,RunTimeTicks,DateCreated,PrimaryImageAspectRatio,ParentId,SortName,ChildCount,RecursiveItemCount'
const PART_FIELDS = 'Path,Overview,Genres,ProviderIds,PremiereDate,RunTimeTicks,DateCreated,PrimaryImageAspectRatio,ParentId,SortName'

let db: DatabaseSync | undefined
let ready = false

async function open(): Promise<DatabaseSync> {
  if (db) return db
  // Node's own SQLite, still marked experimental: its notice once at start is all it says.
  const { DatabaseSync } = await import('node:sqlite')
  mkdirSync(dirname(config.catalogFile), { recursive: true })
  db = new DatabaseSync(config.catalogFile)
  db.exec(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS items (
      id TEXT PRIMARY KEY,
      type TEXT NOT NULL,
      series TEXT,
      season TEXT,
      sort TEXT,
      created TEXT,
      etag TEXT,
      json TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS items_type ON items(type);
    CREATE INDEX IF NOT EXISTS items_series ON items(series);
    CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT);
  `)
  // A catalogue from before titles were glanced at by fingerprint.
  const columns = db.prepare('PRAGMA table_info(items)').all() as { name: string }[]
  if (!columns.some((c) => c.name === 'etag')) db.exec('ALTER TABLE items ADD COLUMN etag TEXT')
  return db
}

const meta = (key: string) => (db!.prepare('SELECT value FROM meta WHERE key = ?').get(key) as { value: string } | undefined)?.value
const setMeta = (key: string, value: string) => db!.prepare('INSERT INTO meta(key, value) VALUES(?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(key, value)

function put(items: BaseItemDto[], etags?: Map<string, string | null>) {
  const upsert = db!.prepare(
    'INSERT INTO items(id, type, series, season, sort, created, etag, json) VALUES(?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET type = excluded.type, series = excluded.series, season = excluded.season, sort = excluded.sort, created = excluded.created, etag = excluded.etag, json = excluded.json',
  )
  db!.exec('BEGIN')
  try {
    for (const item of items) {
      if (!item.Id || !item.Type) continue
      // What's the viewer's own (progress, favourite) is Jellyfin's, asked per viewer.
      const { UserData: _, ...rest } = item
      upsert.run(item.Id, item.Type, item.SeriesId ?? null, item.SeasonId ?? null, item.SortName ?? item.Name ?? '', item.DateCreated ?? null, etags?.get(item.Id) ?? null, JSON.stringify(rest))
    }
    db!.exec('COMMIT')
  } catch (err) {
    db!.exec('ROLLBACK')
    throw err
  }
}

/** Every item of these kinds, a page at a time (all of them, or those saved since `since`). */
async function fetchAll(types: string, fields: string, since?: string): Promise<BaseItemDto[]> {
  const out: BaseItemDto[] = []
  for (let start = 0; ; start += PAGE) {
    const q = new URLSearchParams({ Recursive: 'true', IncludeItemTypes: types, Fields: fields, EnableUserData: 'false', IsVirtualItem: 'false', StartIndex: String(start), Limit: String(PAGE), SortBy: 'SortName' })
    if (since) q.set('MinDateLastSaved', since)
    const { Items, TotalRecordCount } = await admin<{ Items?: BaseItemDto[]; TotalRecordCount?: number }>(`Items?${q}`, 180_000)
    out.push(...(Items ?? []))
    if (!Items?.length || out.length >= (TotalRecordCount ?? 0)) return out
  }
}


let syncing = false

type Glance = { Id: string; Etag?: string; ImageTags?: Record<string, string>; BackdropImageTags?: string[] }

/** Films and shows by id, in full: a few at a time, an address of all would be too long. */
async function fetchTitles(ids: string[]): Promise<BaseItemDto[]> {
  const out: BaseItemDto[] = []
  for (let i = 0; i < ids.length; i += 100) {
    const q = new URLSearchParams({ Ids: ids.slice(i, i + 100).join(','), Fields: TITLE_FIELDS, EnableUserData: 'false' })
    out.push(...((await admin<{ Items?: BaseItemDto[] }>(`Items?${q}`, 180_000)).Items ?? []))
  }
  return out
}

/**
 * The films and shows brought up to date. Jellyfin's "saved since" doesn't hold for them (it
 * answers every one), so: a glance at all (each one's fingerprint and its pictures' stamps), then
 * in full only those whose fingerprint changed. Pictures replaced on disk change no fingerprint,
 * only their stamps: those are put right in place.
 */
async function syncTitles(): Promise<number> {
  // Which there are (lean), then each one's fingerprint and pictures asked by id: Jellyfin answers
  // that from what it holds in memory, which knows of artwork replaced on disk before its
  // database does (a long list's stamps lag behind).
  const q = new URLSearchParams({ Recursive: 'true', IncludeItemTypes: 'Movie,Series', Fields: '', EnableImages: 'false', EnableUserData: 'false', EnableTotalRecordCount: 'false' })
  const ids = ((await admin<{ Items?: { Id: string }[] }>(`Items?${q}`)).Items ?? []).map((i) => i.Id)
  if (!ids.length) return 0 // an empty answer is likelier a hiccup than a library emptied
  const glance: Glance[] = []
  for (let i = 0; i < ids.length; i += 100) {
    const by = new URLSearchParams({ Ids: ids.slice(i, i + 100).join(','), Fields: 'Etag', EnableUserData: 'false', EnableImageTypes: 'Primary,Backdrop,Thumb,Logo', ImageTypeLimit: '1' })
    glance.push(...((await admin<{ Items?: Glance[] }>(`Items?${by}`)).Items ?? []))
  }
  const stored = new Map(
    (db!.prepare("SELECT id, etag, json FROM items WHERE type IN ('Movie', 'Series')").all() as { id: string; etag: string | null; json: string }[]).map((r) => [r.id, r]),
  )
  const changed = glance.filter((g) => !g.Etag || stored.get(g.Id)?.etag !== g.Etag).map((g) => g.Id)
  const isChanged = new Set(changed)
  const fetched = await fetchTitles(changed)
  const etags = new Map(glance.map((g) => [g.Id, g.Etag ?? null]))
  put(fetched, etags)

  const restamp = db!.prepare('UPDATE items SET json = ? WHERE id = ?')
  let pictures = 0
  for (const g of glance) {
    const row = stored.get(g.Id)
    if (!row || isChanged.has(g.Id)) continue
    const item = JSON.parse(row.json) as BaseItemDto
    const same = JSON.stringify(item.ImageTags ?? {}) === JSON.stringify(g.ImageTags ?? {}) && (item.BackdropImageTags?.[0] ?? '') === (g.BackdropImageTags?.[0] ?? '')
    if (same) continue
    item.ImageTags = g.ImageTags
    item.BackdropImageTags = [...(g.BackdropImageTags ?? []), ...(item.BackdropImageTags?.slice(1) ?? [])]
    restamp.run(JSON.stringify(item), g.Id)
    pictures++
  }

  const keep = new Set(ids)
  const drop = db!.prepare('DELETE FROM items WHERE id = ? OR series = ?')
  let gone = 0
  for (const id of stored.keys()) {
    if (keep.has(id)) continue
    drop.run(id, id)
    gone++
  }
  return fetched.length + pictures + gone
}

/** Seasons and episodes: those saved since the last time (here Jellyfin's "saved since" holds). */
async function syncParts(since?: string): Promise<number> {
  const parts = await fetchAll('Season,Episode', PART_FIELDS, since)
  put(parts)
  return parts.length
}

/** Seasons and episodes no longer there: their ids, all at once (lean), against ours. */
async function sweepParts(): Promise<number> {
  const q = new URLSearchParams({ Recursive: 'true', IncludeItemTypes: 'Season,Episode', Fields: '', EnableImages: 'false', EnableUserData: 'false', IsVirtualItem: 'false', EnableTotalRecordCount: 'false' })
  const keep = new Set(((await admin<{ Items?: { Id: string }[] }>(`Items?${q}`, 180_000)).Items ?? []).map((i) => i.Id))
  if (!keep.size) return 0 // an empty answer is likelier a hiccup than a library emptied
  const drop = db!.prepare('DELETE FROM items WHERE id = ?')
  let gone = 0
  for (const r of db!.prepare("SELECT id FROM items WHERE type IN ('Season', 'Episode')").all() as { id: string }[]) {
    if (keep.has(r.id)) continue
    drop.run(r.id)
    gone++
  }
  return gone
}

/** Up to date with Jellyfin: what changed since the last time, or everything the first time. */
export async function syncCatalog({ sweep = false } = {}): Promise<void> {
  if (syncing || !adminKey()) return
  syncing = true
  const started = Date.now()
  try {
    await open()
    // Asked from a minute before, so nothing saved while a sync ran slips between two.
    const now = new Date(Date.now() - 60_000).toISOString()
    const since = meta('synced')
    const titles = await syncTitles()
    const parts = await syncParts(since)
    const gone = sweep && since ? await sweepParts() : 0
    setMeta('synced', now)
    setMeta('fields', FIELDS_VERSION)
    if (sweep || !since) setMeta('swept', now)
    ready = true
    titlesCache = undefined
    const all = titles + parts + gone
    if (!since || all) console.log(`catalog: ${since ? 'changes' : 'everything'}: ${titles} titles, ${parts} seasons and episodes${gone ? `, ${gone} gone` : ''} in ${Math.round((Date.now() - started) / 1000)}s`)
  } catch (err) {
    console.error('catalog: sync:', (err as Error).message)
  } finally {
    syncing = false
  }
}

/** The catalogue kept up to date: at start (what's already there serves at once), then on a timer. */
export async function keepCatalog(): Promise<void> {
  if (!adminKey()) return console.log('catalog: no JELLYFIN_API_KEY, no catalogue (search and Home ask Jellyfin)')
  await open()
  const count = (db!.prepare('SELECT count(*) AS n FROM items').get() as { n: number }).n
  ready = count > 0
  if (meta('fields') !== FIELDS_VERSION) {
    db!.exec("UPDATE items SET etag = NULL; DELETE FROM meta WHERE key = 'synced'")
  }
  const swept = meta('swept')
  void syncCatalog({ sweep: !swept || Date.now() - Date.parse(swept) > GONE_MS })
  setInterval(() => void syncCatalog(), CHANGES_MS).unref()
  setInterval(() => void syncCatalog({ sweep: true }), GONE_MS).unref()
}

export const catalogReady = () => ready

/** The list of titles worked out again (the library index changed what's on disk). */
export const forgetTitles = () => {
  titlesCache = undefined
}

/** The database the catalogue lives in, for what else ZonTV keeps beside it (userData.ts). */
export const database = open

/** A title's seasons and episodes, by its id (a show's or a season's). */
export function partsOf(id: string): string[] {
  if (!db) return []
  return (db.prepare('SELECT id FROM items WHERE series = ? OR season = ?').all(id, id) as { id: string }[]).map((r) => r.id)
}

/** These items as the catalogue keeps them (Jellyfin's answer, minus what's the viewer's), by id. */
export function itemsById(ids: string[]): Map<string, BaseItemDto> {
  const out = new Map<string, BaseItemDto>()
  const get = db?.prepare('SELECT json FROM items WHERE id = ?')
  for (const id of ids) {
    const row = get?.get(id) as { json: string } | undefined
    if (row) out.set(id, JSON.parse(row.json) as BaseItemDto)
  }
  return out
}

/** A show's seasons and episodes as the catalogue keeps them (Jellyfin's answer, minus what's the viewer's). */
export function showParts(seriesId: string): { seasons: BaseItemDto[]; episodes: BaseItemDto[] } {
  const rows = (db?.prepare('SELECT type, json FROM items WHERE series = ?').all(seriesId) ?? []) as { type: string; json: string }[]
  const seasons: BaseItemDto[] = []
  const episodes: BaseItemDto[] = []
  for (const r of rows) {
    const item = JSON.parse(r.json) as BaseItemDto
    // Jellyfin's placeholders for what isn't on disk (missing episodes, their seasons): it leaves them out too.
    if (item.LocationType === 'Virtual') continue
    if (r.type === 'Season') seasons.push(item)
    else if (r.type === 'Episode' && onDisk(item.Path, item.DateCreated)) episodes.push(item)
  }
  return { seasons, episodes }
}

/** What the catalogue holds this id as (Movie, Series, Season, Episode), and its show and season. */
export function kindOf(id: string): { type: string; series: string | null; season: string | null } | undefined {
  return db?.prepare('SELECT type, series, season FROM items WHERE id = ?').get(id) as { type: string; series: string | null; season: string | null } | undefined
}

let titlesCache: BaseItemDto[] | undefined

/** Every film and show, by name. */
export function titles(): BaseItemDto[] {
  if (!db || !ready) return []
  titlesCache ??= real((db.prepare("SELECT json FROM items WHERE type IN ('Movie', 'Series') ORDER BY sort COLLATE NOCASE").all() as { json: string }[]).map((r) => JSON.parse(r.json) as BaseItemDto))
  return titlesCache
}

/**
 * Only what is on disk (library.ts, where there is an index): a film by its file, a show by having an episode that is.
 * Jellyfin keeps listing some whose files are gone.
 */
function real(all: BaseItemDto[]): BaseItemDto[] {
  if (!libraryReady()) return all
  const shows = new Set<string>()
  for (const r of db!.prepare("SELECT series, json FROM items WHERE type = 'Episode'").all() as { series: string | null; json: string }[]) {
    if (!r.series || shows.has(r.series)) continue
    const e = JSON.parse(r.json) as BaseItemDto
    if (onDisk(e.Path, e.DateCreated)) shows.add(r.series)
  }
  return all.filter((item) => (item.Type === 'Series' ? shows.has(item.Id ?? '') : onDisk(item.Path, item.DateCreated)))
}

const VISIBLE_MS = 10 * 60_000
const visibleCache = new Map<string, { ids: Set<string>; until: number }>()

/**
 * The films and shows this profile may see, as Jellyfin says (its libraries, age limit, blocked
 * tags): ids only, kept a few minutes.
 */
export async function visibleTitles(who: Viewer): Promise<Set<string>> {
  const kept = visibleCache.get(who.userId)
  if (kept && kept.until > Date.now()) return kept.ids
  const res = await fetch(
    new URL(`/Items?userId=${who.userId}&Recursive=true&IncludeItemTypes=Movie,Series&EnableImages=false&EnableUserData=false&Fields=&EnableTotalRecordCount=false`, config.jellyfin),
    { headers: { Authorization: who.api.authorizationHeader }, signal: AbortSignal.timeout(30_000) },
  )
  if (!res.ok) throw new Error(`Jellyfin visible: ${res.status}`)
  const ids = new Set(((await res.json()) as { Items?: { Id: string }[] }).Items?.map((i) => i.Id))
  visibleCache.set(who.userId, { ids, until: Date.now() + VISIBLE_MS })
  return ids
}
