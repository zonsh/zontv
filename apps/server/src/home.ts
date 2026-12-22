import { readFile } from 'node:fs/promises'
import type { IncomingMessage, ServerResponse } from 'node:http'
import type { BaseItemDto } from '@jellyfin/sdk/lib/generated-client/models'
import {
  CARD_FIELDS,
  continueOptions,
  discoverPlan,
  favoritesOptions,
  forYou,
  historyOptions,
  titleOf,
  featuredOptions,
  genreRowOptions,
  genresOfTheDay,
  genresOptions,
  idOf,
  latestOptions,
  librariesOptions,
  readDiscover,
  similarOptions,
  titlesOptions,
  topRatedOptions,
  watchedLast,
  type DiscoverFile,
  type Genre,
} from '@zontv/core'
import { viewerOf } from './auth.ts'
import { catalogReady } from './catalog.ts'
import * as fromCatalog from './catalogRows.ts'
import { config } from './config.ts'
import { continueOf } from './continue.ts'
import { favoritesOf, historyOf } from './mine.ts'
import { warmSearch } from './search.ts'

/**
 * Home in one answer: every query the start page asks (core's, the apps' own), asked here at once
 * over the fast way to Jellyfin, and handed over for the app to put in its cache under the same
 * keys. A part that fails is left out, and the app asks for it itself.
 */
export interface HomeFeed {
  version: 1
  continue?: BaseItemDto[]
  libraries?: BaseItemDto[]
  favorites?: BaseItemDto[]
  history?: string[]
  featured?: BaseItemDto[]
  genres?: Genre[]
  discover: DiscoverFile | null
  latest: Record<string, BaseItemDto[]>
  genreRows: { variants: string[]; data: BaseItemDto[] }[]
  similar: Record<string, BaseItemDto[]>
  titles: { name: string; ids: string[]; data: BaseItemDto[] }[]
  topRated: { movie?: BaseItemDto[]; series?: BaseItemDto[] }
}

export async function readFileJson(): Promise<DiscoverFile | null> {
  try {
    const file = JSON.parse(await readFile(config.discoverFile, 'utf8')) as DiscoverFile
    return file.version === 1 ? file : null
  } catch {
    return null
  }
}

/** A part's answer, or undefined where it failed (logged, without anything of the request). */
async function part<T>(name: string, run: () => Promise<T>): Promise<T | undefined> {
  try {
    return await run()
  } catch (err) {
    console.error(`home: ${name}:`, (err as Error).message)
    return undefined
  }
}

export async function serveHome(req: IncomingMessage, res: ServerResponse): Promise<void> {
  res.setHeader('Cache-Control', 'private, no-store')
  const who = await viewerOf(req)
  if (!who) {
    res.statusCode = 401
    return void res.end()
  }
  const started = Date.now()
  warmSearch(who)
  const viewer = () => ({ api: who.api, userId: who.userId })
  const ac = new AbortController()
  req.on('close', () => {
    if (!res.writableEnded) ac.abort()
  })
  const signal = ac.signal
  const run = <T>(name: string, options: { queryFn: (c: { signal?: AbortSignal }) => Promise<T> }) => part(name, () => options.queryFn({ signal }))

  // ZonTV's catalogue where it's in: the rows of titles come from it, and what's the viewer's own
  // (Continue watching, My list, what they watched) from ZonTV's watch record.
  const catalog = catalogReady() ? await part('catalog', () => fromCatalog.visible(who)) : undefined
  const [watching, libraries, favorites, featured, genres, file, history] = await Promise.all([
    (catalog ? part('continue', () => continueOf(who)) : Promise.resolve(undefined)).then(
      (ours) => ours ?? run('continue', continueOptions(viewer, undefined, { fields: CARD_FIELDS })),
    ),
    run('libraries', librariesOptions(viewer)),
    (catalog ? part('favorites', () => favoritesOf(who)) : Promise.resolve(undefined)).then((ours) => ours ?? run('favorites', favoritesOptions(viewer))),
    catalog ? fromCatalog.featured(catalog) : run('featured', featuredOptions(viewer)),
    catalog ? fromCatalog.genres(catalog) : run('genres', genresOptions(viewer)),
    readFileJson(),
    (catalog ? part('history', () => historyOf(who)) : Promise.resolve(undefined)).then((ours) => ours ?? run('history', historyOptions(viewer))),
  ])
  const tmdb = file ? readDiscover(file) : null

  // The rows, as the app picks them today.
  const titleRows: { name: string; ids: string[] }[] = []
  const last = watchedLast(watching)
  for (const t of last) {
    const ids = tmdb?.like(t.id) ?? []
    if (ids.length) titleRows.push({ name: `like:${t.id}`, ids })
  }
  if (tmdb && history && favorites && watching) {
    const ids = forYou(tmdb, history, favorites.map(idOf), watching.map(titleOf))
    if (ids.length) titleRows.push({ name: 'forYou', ids })
  }
  if (tmdb) {
    const plan = discoverPlan(tmdb)
    titleRows.push(...plan.popular, plan.fresh, ...plan.themes)
    if (plan.franchise) titleRows.push(plan.franchise)
  }
  const picked = genres ? genresOfTheDay(genres) : []

  const [latest, genreRows, similar, titles, movie, series] = await Promise.all([
    Promise.all((libraries ?? []).map(async (lib) => [idOf(lib), await run('latest', latestOptions(viewer, idOf(lib)))] as const)),
    Promise.all(picked.map(async (g) => ({ variants: g.variants, data: catalog ? fromCatalog.genreRow(catalog, g.variants) : await run('genre', genreRowOptions(viewer, g.variants)) }))),
    Promise.all(last.map(async (t) => [t.id, catalog ? fromCatalog.similar(catalog, t.id, tmdb?.like(t.id) ?? []) : await run('similar', similarOptions(viewer, t.id))] as const)),
    Promise.all(titleRows.filter((r) => r.ids.length).map(async (r) => ({ ...r, data: catalog ? fromCatalog.byIds(catalog, r.ids) : await run(r.name, titlesOptions(viewer, r.name, r.ids)) }))),
    tmdb ? undefined : catalog ? fromCatalog.topRated(catalog, 'movie') : run('top', topRatedOptions(viewer, 'movie')),
    tmdb ? undefined : catalog ? fromCatalog.topRated(catalog, 'series') : run('top', topRatedOptions(viewer, 'series')),
  ])
  // The catalogue's cards with the viewer's own marks on them, in one ask.
  if (catalog) {
    const lists = [featured, ...genreRows.map((r) => r.data), ...titles.map((t) => t.data), ...similar.map(([, l]) => l), movie, series].filter((l): l is BaseItemDto[] => !!l)
    await part('user data', () => fromCatalog.withUserData(who, lists, signal))
  }

  const defined = <K, V>(e: readonly [K, V | undefined]): e is readonly [K, V] => e[1] !== undefined
  const has = <T extends { data?: unknown }>(x: T): x is T & { data: NonNullable<T['data']> } => x.data !== undefined
  const feed: HomeFeed = {
    version: 1,
    continue: watching,
    libraries,
    favorites,
    history,
    featured,
    genres,
    discover: file,
    latest: Object.fromEntries(latest.filter(defined)),
    genreRows: genreRows.filter(has),
    similar: Object.fromEntries(similar.filter(defined)),
    titles: titles.filter(has),
    topRated: { movie, series },
  }
  if (signal.aborted) return
  res.setHeader('Content-Type', 'application/json')
  res.setHeader('Server-Timing', `home;dur=${Date.now() - started}`)
  res.end(JSON.stringify(feed))
}

/**
 * GET /zontv/similar/{id}: the titles like one (catalogRows' similar), with the viewer's marks; 404
 * where the catalogue can't say (the app asks Jellyfin then).
 */
export async function serveSimilar(req: IncomingMessage, res: ServerResponse, id: string): Promise<void> {
  if (!catalogReady()) return void ((res.statusCode = 404), res.end())
  const who = await viewerOf(req)
  if (!who) return void ((res.statusCode = 401), res.end())
  const [all, file] = await Promise.all([fromCatalog.visible(who), readFileJson()])
  if (!all.some((i) => i.Id === id)) return void ((res.statusCode = 404), res.end())
  const list = fromCatalog.similar(all, id, (file && readDiscover(file)?.like(id)) || [])
  await fromCatalog.withUserData(who, [list])
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.setHeader('Cache-Control', 'private, no-store')
  res.end(JSON.stringify(list))
}
