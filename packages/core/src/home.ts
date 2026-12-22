import { BaseItemKind, ImageType, ItemFields, ItemSortBy, SortOrder, type BaseItemDto } from '@jellyfin/sdk/lib/generated-client/models'
import { getLibraryApi } from '@jellyfin/sdk/lib/utils/api/library-api'
import { getUserViewApi } from '@jellyfin/sdk/lib/utils/api/user-view-api'
import { CARD_IMAGE_TYPES } from './artwork'
import type { Viewer } from './episodes'
import { idOf } from './ids'
import { keys } from './keys'

/**
 * Home's queries, for the web app, the TV and the ZonTV server alike: the server asks them all at
 * once and hands the answers over under these keys (the home feed), the apps ask them one by one
 * where it doesn't. One definition, so the two can't drift apart.
 */

type Signal = { signal?: AbortSignal }

export const CARD_FIELDS = [ItemFields.Overview, ItemFields.PrimaryImageAspectRatio, ItemFields.Genres]
/** What a row of cards asks for of each title: its fields and pictures. */
export const CARD_LIST = { fields: CARD_FIELDS, ...CARD_IMAGE_TYPES }

const TITLES = [BaseItemKind.Movie, BaseItemKind.Series]
const KINDS = { movie: [BaseItemKind.Movie], series: [BaseItemKind.Series] }

/** The film and show libraries the viewer sees. */
export const librariesOptions = (viewer: () => Viewer) => ({
  queryKey: keys.views(),
  queryFn: async ({ signal }: Signal) => {
    const { api, userId } = viewer()
    const { data } = await getUserViewApi(api).getUserViews({ userId }, { signal })
    return (data.Items ?? []).filter((v) => v.CollectionType === 'movies' || v.CollectionType === 'tvshows')
  },
})

/** A library's newest, for its row on Home. */
export const latestOptions = (viewer: () => Viewer, parentId: string) => ({
  queryKey: keys.latest(parentId, undefined),
  queryFn: async ({ signal }: Signal) => {
    const { api, userId } = viewer()
    return (await getLibraryApi(api).getLatestMedia({ userId, parentId, limit: 24, ...CARD_LIST }, { signal })).data
  },
})

/** A handful of random films and shows with backdrops, for the billboard; stays put for the session. */
export const featuredOptions = (viewer: () => Viewer) => ({
  queryKey: keys.featured(),
  staleTime: 'static' as const,
  gcTime: Infinity,
  queryFn: async ({ signal }: Signal) => {
    const { api, userId } = viewer()
    const { data } = await getLibraryApi(api).getItems(
      {
        userId,
        recursive: true,
        includeItemTypes: TITLES,
        imageTypes: [ImageType.Backdrop],
        hasOverview: true,
        sortBy: [ItemSortBy.Random],
        limit: 6,
        fields: [...CARD_FIELDS, ItemFields.Taglines],
      },
      { signal },
    )
    return data.Items ?? []
  },
})

/** Titles like one, by the server's own measure. */
export const similarOptions = (viewer: () => Viewer, itemId: string | undefined) => ({
  queryKey: keys.similar(itemId),
  queryFn: async ({ signal }: Signal) => {
    const { api, userId } = viewer()
    return (await getLibraryApi(api).getSimilarItems({ itemId: itemId!, userId, limit: 16, ...CARD_LIST }, { signal })).data.Items ?? []
  },
})

/**
 * The ten best-rated films or shows, Home's Top 10 where there's no discovery file. A title kept
 * in two libraries (the German and the English version) counts once: the main library's.
 */
export const topRatedOptions = (viewer: () => Viewer, type: 'movie' | 'series') => ({
  queryKey: keys.topRated(type),
  staleTime: 'static' as const,
  gcTime: Infinity,
  queryFn: async ({ signal }: Signal) => {
    const { api, userId } = viewer()
    const { data } = await getLibraryApi(api).getItems(
      {
        userId,
        recursive: true,
        includeItemTypes: KINDS[type],
        sortBy: [ItemSortBy.CommunityRating, ItemSortBy.SortName],
        sortOrder: [SortOrder.Descending, SortOrder.Ascending],
        limit: 20,
        fields: [...CARD_FIELDS, ItemFields.ProviderIds],
        enableImageTypes: [ImageType.Primary],
        imageTypeLimit: 1,
      },
      { signal },
    )
    const seen = new Set<string>()
    return (data.Items ?? [])
      .filter((item) => {
        const id = item.ProviderIds?.Tmdb ?? `${item.Name}|${item.ProductionYear}`
        if (seen.has(id)) return false
        seen.add(id)
        return true
      })
      .slice(0, 10)
  },
})

/** A shuffled row of one genre (all its names on the server) for Home; stays put for the session. */
export const genreRowOptions = (viewer: () => Viewer, variants: string[]) => ({
  queryKey: keys.genreRow(variants),
  staleTime: 'static' as const,
  gcTime: Infinity,
  queryFn: async ({ signal }: Signal) => {
    const { api, userId } = viewer()
    const { data } = await getLibraryApi(api).getItems(
      { userId, recursive: true, includeItemTypes: TITLES, genres: variants, sortBy: [ItemSortBy.Random], limit: 20, ...CARD_LIST },
      { signal },
    )
    return data.Items ?? []
  },
})

/** My list: the viewer's favourite films and shows, by name. */
export const favoritesOptions = (viewer: () => Viewer) => ({
  queryKey: keys.favorites(),
  queryFn: async ({ signal }: Signal) => {
    const { api, userId } = viewer()
    const { data } = await getLibraryApi(api).getItems(
      { userId, recursive: true, includeItemTypes: TITLES, isFavorite: true, sortBy: [ItemSortBy.SortName], ...CARD_LIST },
      { signal },
    )
    return data.Items ?? []
  },
})

/**
 * Titles by id, in that order, as this viewer sees them (a discovery row): what they may not see
 * (a child's profile) or what's gone from the library since is left out by the server.
 */
export const titlesOptions = (viewer: () => Viewer, name: string, ids: string[] | undefined) => ({
  queryKey: keys.discoverRow(name, ids?.join(',')),
  staleTime: 'static' as const,
  queryFn: async ({ signal }: Signal): Promise<BaseItemDto[]> => {
    const { api, userId } = viewer()
    const { data } = await getLibraryApi(api).getItems({ userId, ids: ids!, ...CARD_LIST }, { signal })
    const found = new Map((data.Items ?? []).map((item) => [idOf(item), item]))
    return ids!.flatMap((id) => found.get(id) ?? [])
  },
})

const GENRE_ALIASES: Record<string, string> = {
  'sci-fi': 'Science Fiction',
  'science-fiction': 'Science Fiction',
  sport: 'Sports',
  'komödie': 'Comedy',
  liebesfilm: 'Romance',
  abenteuer: 'Adventure',
  krimi: 'Crime',
  familie: 'Family',
  dokumentarfilm: 'Documentary',
  kriegsfilm: 'War',
  historie: 'History',
  zeichentrick: 'Animation',
  musik: 'Music',
}

/** One name for a genre the server knows by several (a German and an English tag, "Sci-Fi"). */
export function canonicalGenre(name: string): string {
  return GENRE_ALIASES[name.toLowerCase()] ?? name
}

export interface Genre {
  name: string
  /** Every raw genre name on the server that maps to this one. */
  variants: string[]
  movies: number
  shows: number
  /** A few of its titles, by id, for a picture beside its name. */
  sample?: string[]
}

const GENRE_SAMPLE = 6

/**
 * Genres with counts, from one light pass over every film and show (the genre endpoint gives no
 * counts, and one request per genre would be dozens).
 */
export const genresOptions = (viewer: () => Viewer) => ({
  queryKey: keys.genres(),
  staleTime: 60 * 60_000,
  gcTime: 60 * 60_000,
  queryFn: async ({ signal }: Signal) => {
    const { api, userId } = viewer()
    const { data } = await getLibraryApi(api).getItems(
      { userId, recursive: true, includeItemTypes: TITLES, fields: [ItemFields.Genres], enableImages: false, enableUserData: false, enableTotalRecordCount: false },
      { signal },
    )
    const byName = new Map<string, Genre>()
    for (const item of data.Items ?? []) {
      for (const raw of new Set(item.Genres ?? [])) {
        const name = canonicalGenre(raw)
        const g = byName.get(name) ?? { name, variants: [], movies: 0, shows: 0, sample: [] }
        if (!g.variants.includes(raw)) g.variants.push(raw)
        if (item.Type === BaseItemKind.Series) g.shows++
        else g.movies++
        if (item.Id && g.sample && g.sample.length < GENRE_SAMPLE) g.sample.push(item.Id)
        byName.set(name, g)
      }
    }
    return [...byName.values()].sort((a, b) => a.name.localeCompare(b.name))
  },
})

const DAY_MS = 86_400_000
const GENRE_ROWS = 4
const GENRE_POOL = 12

/** The day's pick from a list: a different one each day, the same all day (and on every device). */
export function ofTheDay<T>(list: T[], offset = 0, now = Date.now()): T | undefined {
  const day = Math.floor(now / DAY_MS)
  return list.length ? list[(day + offset) % list.length] : undefined
}

/** A few of the larger genres, a different set each day. */
export function genresOfTheDay(genres: Genre[], now = Date.now()): Genre[] {
  const pool = [...genres].sort((a, b) => b.movies + b.shows - (a.movies + a.shows)).slice(0, GENRE_POOL)
  const day = Math.floor(now / DAY_MS)
  return Array.from({ length: Math.min(GENRE_ROWS, pool.length) }, (_, i) => pool[(day * 5 + i * 7) % pool.length]).filter(
    (g, i, all): g is Genre => !!g && all.indexOf(g) === i,
  )
}

/** The film, or the show an episode (or season) is of: the title a card stands for. */
export const titleOf = (item: BaseItemDto) => item.SeriesId ?? idOf(item)

/** How many "Because you watched" rows: one for each of the titles watched last. */
export const BECAUSE_ROWS = 2

/** The titles watched last, one per show, for "Because you watched". */
export function watchedLast(watching: BaseItemDto[] | undefined): { id: string; name: string }[] {
  const titles: { id: string; name: string }[] = []
  for (const item of watching ?? []) {
    const id = titleOf(item)
    if (titles.some((t) => t.id === id)) continue
    titles.push({ id, name: item.SeriesName ?? item.Name ?? '' })
    if (titles.length === BECAUSE_ROWS) break
  }
  return titles
}

/** The nightly discovery file (apps/discover): ids written once, every list by their place. */
export interface DiscoverFile {
  version: 1
  ids: string[]
  popular: { movie: number[]; series: number[] }
  fresh: number[]
  themes: Record<ThemeKey, number[]>
  franchises: { name: string; items: number[] }[]
  recs: Record<string, number[]>
  /** A YouTube id per title (by its place), German where there's one. */
  trailers?: Record<string, string>
}
export type ThemeKey = 'book' | 'trueStory' | 'gems' | 'short'
export const THEMES: ThemeKey[] = ['gems', 'book', 'trueStory', 'short']

/** The discovery file as lists of ids. */
export interface Discover {
  popular: { movie: string[]; series: string[] }
  fresh: string[]
  themes: Record<ThemeKey, string[]>
  franchises: { name: string; items: string[] }[]
  /** The titles like one (by its id), the library's only. */
  like: (id: string) => string[]
  /** A title's trailer on YouTube (its id there), if TMDB knows one. */
  trailer: (id: string) => string | undefined
}

export function readDiscover(file: DiscoverFile): Discover | null {
  // None of the library found on TMDB: as without a file, and Home shows Jellyfin's own rows.
  if (file.version !== 1 || !file.ids.length) return null
  const at = (list: number[]) => list.flatMap((i) => (file.ids[i] ? [file.ids[i]] : []))
  const byId = new Map<string, number>(file.ids.map((id, i) => [id, i]))
  return {
    popular: { movie: at(file.popular.movie), series: at(file.popular.series) },
    fresh: at(file.fresh),
    themes: Object.fromEntries(Object.entries(file.themes).map(([k, v]) => [k, at(v)])) as Record<ThemeKey, string[]>,
    franchises: file.franchises.map((f) => ({ name: f.name, items: at(f.items) })),
    like: (id) => {
      const i = byId.get(id)
      return i == null ? [] : at(file.recs[i] ?? [])
    },
    trailer: (id) => {
      const i = byId.get(id)
      return i == null ? undefined : file.trailers?.[i]
    },
  }
}

/** What Home shows from the discovery file today: the lists and the names they're asked under. */
export function discoverPlan(tmdb: Discover, now = Date.now()) {
  const themes = [ofTheDay(THEMES, 0, now), ofTheDay(THEMES, 2, now)].filter((k): k is ThemeKey => !!k)
  const franchise = ofTheDay(tmdb.franchises, 0, now)
  return {
    popular: [
      { name: 'popular:movie', ids: tmdb.popular.movie.slice(0, 20) },
      { name: 'popular:series', ids: tmdb.popular.series.slice(0, 20) },
    ],
    fresh: { name: 'fresh', ids: tmdb.fresh.slice(0, 24) },
    themes: themes.map((key) => ({ key, name: `theme:${key}`, ids: tmdb.themes[key].slice(0, 24) })),
    franchise: franchise && { title: franchise.name, name: `franchise:${franchise.name}`, ids: franchise.items },
  }
}

/** How far back "For you" looks: the titles watched last, newest first. */
const HISTORY_ITEMS = 300
const HISTORY_TITLES = 40
const FOR_YOU_LENGTH = 24

/**
 * The titles the viewer has watched, newest first, one per film or show (from the films and
 * episodes they finished): what "For you" is worked out from, and what it leaves out.
 */
export const historyOptions = (viewer: () => Viewer) => ({
  queryKey: keys.history(),
  staleTime: 10 * 60_000,
  queryFn: async ({ signal }: Signal): Promise<string[]> => {
    const { api, userId } = viewer()
    const { data } = await getLibraryApi(api).getItems(
      {
        userId,
        recursive: true,
        includeItemTypes: [BaseItemKind.Movie, BaseItemKind.Episode],
        isPlayed: true,
        sortBy: [ItemSortBy.DatePlayed],
        sortOrder: [SortOrder.Descending],
        limit: HISTORY_ITEMS,
        enableImages: false,
        enableTotalRecordCount: false,
      },
      { signal },
    )
    const titles: string[] = []
    for (const item of data.Items ?? []) {
      const id = titleOf(item)
      if (!titles.includes(id)) titles.push(id)
    }
    return titles
  },
})

/**
 * "For you": what's like the titles this viewer watched and keeps on their list, by TMDB's
 * recommendations. A title counts more the more of theirs point to it, the more recently they
 * watched those and the higher TMDB lists it; what they watched or are watching is left out.
 */
export function forYou(tmdb: Discover, history: string[], favourites: string[], continuing: string[]): string[] {
  const seen = new Set([...history, ...continuing])
  const score = new Map<string, number>()
  const sources = [...history.slice(0, HISTORY_TITLES).map((id, rank) => ({ id, weight: 1 / (1 + rank * 0.15) })), ...favourites.map((id) => ({ id, weight: 0.6 }))]
  for (const { id, weight } of sources) {
    tmdb.like(id).forEach((like, at) => {
      if (seen.has(like) || favourites.includes(like)) return
      score.set(like, (score.get(like) ?? 0) + weight * (1 - at / 20))
    })
  }
  return [...score.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, FOR_YOU_LENGTH)
    .map(([id]) => id)
}
