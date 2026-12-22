#!/usr/bin/env node
/**
 * ZonTV's discovery file, made once a night: every film and show in the Jellyfin library looked
 * up on TMDB (its recommendations and similar titles, its popularity, keywords and franchise),
 * and kept only where it points back into the library. The web app and the TV read the file
 * (served after sign-in, apps/web/discoverServe.ts); without it they show the rows Jellyfin
 * alone gives.
 *
 * The TMDB key stays here, on the server: a key in the browser is anyone's.
 *
 * Settings, from the environment:
 *   JELLYFIN_URL           default http://localhost:8096
 *   JELLYFIN_API_KEY       or JELLYFIN_API_KEY_FILE, a file with it
 *   TMDB_API_KEY           or TMDB_API_KEY_FILE; the household's own, free at themoviedb.org
 *   ZONTV_DISCOVER_FILE    where the file goes (default ~/.local/share/zontv/discover.json)
 *   ZONTV_LANGUAGE         for names and trailers, default en-US
 */
import { renameSync, writeFileSync, mkdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { jellyfinKey as readJellyfinKey, jellyfinUrl as readJellyfinUrl, language, tmdbKey as readTmdbKey } from '../server/src/settings.ts'

const OUT = process.env.ZONTV_DISCOVER_FILE ?? join(homedir(), '.local/share/zontv/discover.json')
const LANGUAGE = language()
const SHORT_LANGUAGE = LANGUAGE.slice(0, 2)
/** TMDB allows about 40 requests a second; a few at a time stays well under it. */
const AT_ONCE = 6
const RECS_PER_TITLE = 16
const LIST_LENGTH = 40
/** TMDB keywords: "based on novel or book", "based on true story". */
const KEYWORD_BOOK = 818
const KEYWORD_TRUE_STORY = 9672

const tmdbKey = readTmdbKey()
const jellyfinUrl = readJellyfinUrl()
const jellyfinKey = readJellyfinKey()
if (!tmdbKey || !jellyfinKey) {
  console.error(`discover: ${[!tmdbKey && 'TMDB_API_KEY', !jellyfinKey && 'JELLYFIN_API_KEY'].filter(Boolean).join(' and ')} missing`)
  process.exit(1)
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

async function jellyfin(path) {
  const res = await fetch(new URL(path, jellyfinUrl.replace(/\/?$/, '/')), {
    headers: { Authorization: `MediaBrowser Client="ZonTV discover", Device="ZonTV server", DeviceId="zontv-discover", Version="0.1.0", Token="${jellyfinKey}"` },
  })
  if (!res.ok) throw new Error(`Jellyfin ${path.split('?')[0]}: ${res.status}`)
  return res.json()
}

/** A v3 key goes in the address, a v4 token in a header. */
const v4 = tmdbKey.length > 40
async function tmdb(path, params = {}) {
  const url = new URL(`https://api.themoviedb.org/3/${path}`)
  for (const [k, v] of Object.entries({ language: LANGUAGE, ...params })) url.searchParams.set(k, v)
  if (!v4) url.searchParams.set('api_key', tmdbKey)
  for (let attempt = 0; attempt < 4; attempt++) {
    const res = await fetch(url, { headers: v4 ? { Authorization: `Bearer ${tmdbKey}` } : {} })
    if (res.status === 404) return undefined
    if (res.status === 429) {
      await sleep(1000 * (Number(res.headers.get('retry-after')) || 2))
      continue
    }
    if (!res.ok) {
      await sleep(1000 * (attempt + 1))
      continue
    }
    return res.json()
  }
  return undefined
}

/** A library in another language ("Filme English"): its titles count only where the main ones have none. */
const SECOND_LANGUAGE = /\b(english|englisch|en|original)\b/i

async function library() {
  const folders = await jellyfin('Library/VirtualFolders')
  const titles = []
  for (const folder of folders) {
    if (!['movies', 'tvshows'].includes(folder.CollectionType) || !folder.ItemId) continue
    const { Items } = await jellyfin(
      `Items?ParentId=${folder.ItemId}&Recursive=true&IncludeItemTypes=Movie,Series&Fields=ProviderIds&EnableImages=false&EnableUserData=false`,
    )
    for (const item of Items ?? []) {
      const tmdbId = item.ProviderIds?.Tmdb
      if (!tmdbId) continue
      titles.push({ id: item.Id, kind: item.Type === 'Series' ? 'tv' : 'movie', tmdbId, second: SECOND_LANGUAGE.test(folder.Name ?? '') })
    }
  }
  return titles
}

async function pool(items, work) {
  let next = 0
  let done = 0
  await Promise.all(
    Array.from({ length: AT_ONCE }, async () => {
      while (next < items.length) {
        const item = items[next++]
        await work(item)
        if (++done % 250 === 0) console.log(`discover: ${done}/${items.length}`)
      }
    }),
  )
}

const started = Date.now()
const titles = await library()
// One Jellyfin item per TMDB title: the main library's, else the other language's.
const byTmdb = new Map()
for (const t of titles) {
  const key = `${t.kind}:${t.tmdbId}`
  const now = byTmdb.get(key)
  if (!now || (now.second && !t.second)) byTmdb.set(key, t)
}
const unique = [...byTmdb.values()]
console.log(`discover: ${titles.length} titles, ${unique.length} on TMDB`)

/**
 * A title's trailer on YouTube: the household's language before English, a trailer before a teaser, the studio's
 * own before anyone's, the newest of those.
 */
function pickTrailer(videos) {
  const rank = (v) => (v.iso_639_1 === SHORT_LANGUAGE ? 0 : 4) + (v.type === 'Trailer' ? 0 : 2) + (v.official ? 0 : 1)
  const fit = videos.filter((v) => v.site === 'YouTube' && /^[\w-]{11}$/.test(v.key ?? '') && (v.type === 'Trailer' || v.type === 'Teaser'))
  fit.sort((a, b) => rank(a) - rank(b) || Date.parse(b.published_at ?? '') - Date.parse(a.published_at ?? ''))
  return fit[0] && { key: fit[0].key }
}

/** Who a title is known by: its directors (a show's creators) and its leading cast, by name. */
const CAST = 10
function peopleOf(d) {
  const directors = [...(d.created_by ?? []), ...(d.credits?.crew ?? []).filter((c) => c.job === 'Director')].map((p) => p.name)
  const cast = (d.credits?.cast ?? []).slice(0, CAST).map((p) => p.name)
  return [...new Set([...directors, ...cast].filter(Boolean))]
}

const facts = new Map()
await pool(unique, async (t) => {
  const d = await tmdb(`${t.kind}/${t.tmdbId}`, { append_to_response: 'recommendations,similar,keywords,videos,credits', include_video_language: `${SHORT_LANGUAGE},en` })
  if (!d) return
  const keywords = (d.keywords?.keywords ?? d.keywords?.results ?? []).map((k) => k.id)
  const pointsTo = [...(d.recommendations?.results ?? []), ...(d.similar?.results ?? [])].map((r) => `${t.kind}:${r.id}`)
  facts.set(t.id, {
    title: t,
    popularity: d.popularity ?? 0,
    vote: d.vote_average ?? 0,
    votes: d.vote_count ?? 0,
    runtime: d.runtime ?? 0,
    released: t.kind === 'movie' ? d.release_date : (d.last_air_date ?? d.first_air_date),
    keywords,
    collection: d.belongs_to_collection ? { id: d.belongs_to_collection.id, name: d.belongs_to_collection.name } : undefined,
    pointsTo,
    trailer: pickTrailer(d.videos?.results ?? []),
    people: peopleOf(d),
  })
})

// Ids written once, referred to by their place: the file stays small.
const ids = []
const indexOf = new Map()
const ref = (id) => {
  if (!indexOf.has(id)) {
    indexOf.set(id, ids.length)
    ids.push(id)
  }
  return indexOf.get(id)
}
const all = [...facts.values()]
const sorted = (list, by) => [...list].sort(by)
const refs = (list) => list.slice(0, LIST_LENGTH).map((f) => ref(f.title.id))

// What's like each title, for "Because you watched": every Jellyfin item of a TMDB title (both
// languages) leads to the same titles, in the main library where it has them.
const recs = {}
for (const f of all) {
  const seen = new Set()
  const like = []
  for (const key of f.pointsTo) {
    const hit = byTmdb.get(key)
    if (!hit || hit.id === f.title.id || seen.has(hit.id)) continue
    seen.add(hit.id)
    like.push(ref(hit.id))
    if (like.length === RECS_PER_TITLE) break
  }
  if (!like.length) continue
  for (const t of titles) if (`${t.kind}:${t.tmdbId}` === `${f.title.kind}:${f.title.tmdbId}`) recs[ref(t.id)] = like
}

const year = Date.now() - 365 * 86_400_000
const movies = all.filter((f) => f.title.kind === 'movie')
const shows = all.filter((f) => f.title.kind === 'tv')
const franchises = new Map()
for (const f of all) {
  if (!f.collection) continue
  const c = franchises.get(f.collection.id) ?? { name: f.collection.name, members: [] }
  c.members.push(f)
  franchises.set(f.collection.id, c)
}

const file = {
  version: 1,
  generated: new Date().toISOString(),
  ids,
  popular: {
    movie: refs(sorted(movies, (a, b) => b.popularity - a.popularity)),
    series: refs(sorted(shows, (a, b) => b.popularity - a.popularity)),
  },
  fresh: refs(sorted(all.filter((f) => f.released && Date.parse(f.released) > year), (a, b) => Date.parse(b.released) - Date.parse(a.released))),
  themes: {
    book: refs(sorted(all.filter((f) => f.keywords.includes(KEYWORD_BOOK)), (a, b) => b.popularity - a.popularity)),
    trueStory: refs(sorted(all.filter((f) => f.keywords.includes(KEYWORD_TRUE_STORY)), (a, b) => b.popularity - a.popularity)),
    // Rated highly by those who saw it, seen by few.
    gems: refs(sorted(all.filter((f) => f.vote >= 7.3 && f.votes >= 80 && f.votes <= 2500), (a, b) => b.vote - a.vote)),
    short: refs(sorted(movies.filter((f) => f.runtime && f.runtime <= 100 && f.vote >= 6.8), (a, b) => b.vote - a.vote)),
  },
  franchises: [...franchises.values()]
    .filter((c) => c.members.length >= 3)
    .map((c) => ({
      name: c.name,
      items: sorted(c.members, (a, b) => Date.parse(a.released ?? '') - Date.parse(b.released ?? '')).map((f) => ref(f.title.id)),
    })),
  recs,
  // A YouTube id per title (each Jellyfin item of it).
  trailers: Object.fromEntries(
    all.flatMap((f) => (f.trailer ? titles.filter((t) => t.kind === f.title.kind && t.tmdbId === f.title.tmdbId).map((t) => [ref(t.id), f.trailer.key]) : [])),
  ),
}

// Who's in each title, for the server's search only (the apps get the file above, not this).
const PEOPLE_OUT = OUT.replace(/\.json$/, '-people.json')
const people = {}
for (const f of all) {
  if (!f.people.length) continue
  for (const t of titles) if (t.kind === f.title.kind && t.tmdbId === f.title.tmdbId) people[t.id] = f.people
}

mkdirSync(dirname(OUT), { recursive: true })
writeFileSync(`${PEOPLE_OUT}.tmp`, JSON.stringify({ version: 1, people }))
renameSync(`${PEOPLE_OUT}.tmp`, PEOPLE_OUT)
writeFileSync(`${OUT}.tmp`, JSON.stringify(file))
renameSync(`${OUT}.tmp`, OUT)
console.log(
  `discover: wrote ${OUT} in ${Math.round((Date.now() - started) / 1000)}s: ${facts.size} looked up, ${Object.keys(recs).length} with titles like them, ${file.franchises.length} franchises`,
)
