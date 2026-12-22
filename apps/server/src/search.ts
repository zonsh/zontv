import { readFile } from 'node:fs/promises'
import type { IncomingMessage, ServerResponse } from 'node:http'
import type { BaseItemDto } from '@jellyfin/sdk/lib/generated-client/models'
import { fetchSearchIndex, fetchSearchRelations, relationsOf, SEARCH_INDEX_FRESH_MS, SEARCH_MIN_LENGTH, searchResults, withPeople, type Relations } from '@zontv/core'
import { viewerOf, type Viewer } from './auth.ts'
import { catalogReady, titles as catalogTitles, visibleTitles } from './catalog.ts'
import { config } from './config.ts'

/** The nightly job's people per title (TMDB's: the library's own lists have no directors). */
async function peopleFile(): Promise<Record<string, string[]>> {
  try {
    const file = JSON.parse(await readFile(config.peopleFile, 'utf8')) as { version: number; people: Record<string, string[]> }
    return file.version === 1 ? file.people : {}
  } catch {
    return {}
  }
}

/** A search answers with at most this many of each kind: a screen's worth and more. */
const MOST = 60

interface Index {
  titles: BaseItemDto[]
  relations: Relations[]
  at: number
}

/**
 * Each profile's titles as it sees them, with what they're known by (directors and cast too, from
 * the nightly job): kept a few minutes, and the next search after that asks again in the
 * background while this one is answered from what's kept.
 */
const indexes = new Map<string, Promise<Index>>()

/** A title as a search answers with it: what a card shows, not the cast and the rest. */
function lean({ People: _p, Studios: _s, Tags: _t, Taglines: _g, Overview: _o, Genres: _n, Path: _path, ...item }: BaseItemDto): BaseItemDto {
  return item
}

/**
 * From ZonTV's catalogue where it's in (the profile's share of it, as Jellyfin says), else from
 * Jellyfin as the apps ask.
 */
async function load(who: Viewer): Promise<Index> {
  if (catalogReady()) {
    const [visible, people] = await Promise.all([visibleTitles(who), peopleFile()])
    const all = catalogTitles().filter((item) => visible.has(item.Id ?? ''))
    return { titles: all.map(lean), relations: withPeople(relationsOf(all), people), at: Date.now() }
  }
  const viewer = { api: who.api, userId: who.userId }
  const [titles, relations, people] = await Promise.all([fetchSearchIndex(viewer), fetchSearchRelations(viewer), peopleFile()])
  return { titles, relations: withPeople(relations, people), at: Date.now() }
}

async function indexFor(who: Viewer): Promise<Index> {
  const kept = indexes.get(who.userId)
  if (!kept) {
    const loading = load(who)
    indexes.set(who.userId, loading)
    loading.catch(() => indexes.delete(who.userId))
    return loading
  }
  const index = await kept.catch(() => undefined)
  if (!index) {
    indexes.delete(who.userId)
    return indexFor(who)
  }
  if (Date.now() - index.at > SEARCH_INDEX_FRESH_MS) {
    // Once: the next asks keep getting this one until the new one is in.
    index.at = Date.now()
    load(who).then(
      (fresh) => indexes.set(who.userId, Promise.resolve(fresh)),
      (err: Error) => console.error('search: index:', err.message),
    )
  }
  return index
}

/** /zontv/search?q=…: core's search (the apps' own), over the profile's titles and their cast. */
export async function serveSearch(req: IncomingMessage, res: ServerResponse): Promise<void> {
  res.setHeader('Cache-Control', 'private, no-store')
  const who = await viewerOf(req)
  if (!who) {
    res.statusCode = 401
    return void res.end()
  }
  const q = new URL(req.url ?? '/', 'http://x').searchParams.get('q') ?? ''
  try {
    const index = await indexFor(who)
    const found = q.length >= SEARCH_MIN_LENGTH ? searchResults(q, index.titles, index.relations) : { named: [], related: [] }
    res.setHeader('Content-Type', 'application/json')
    res.end(JSON.stringify({ named: found.named.slice(0, MOST), related: found.related.slice(0, MOST) }))
  } catch (err) {
    console.error('search:', (err as Error).message)
    res.statusCode = 502
    res.end()
  }
}

/** The profile's index loaded before it's needed: on the home feed, so the first search is quick. */
export function warmSearch(who: Viewer): void {
  void indexFor(who).catch(() => undefined)
}
