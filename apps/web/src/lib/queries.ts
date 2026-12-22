import { BaseItemKind, ImageType, ItemFields, ItemSortBy, SortOrder, type BaseItemDto, type ImageInfo } from '@jellyfin/sdk/lib/generated-client/models'
import { getLibraryApi } from '@jellyfin/sdk/lib/utils/api/library-api'
import { keepPreviousData, queryOptions, useInfiniteQuery, useQuery, type QueryClient } from '@tanstack/react-query'
import { useMemo } from 'react'
import { pickHeroImage } from './images'
import { CARD_FIELDS, CARD_IMAGE_TYPES, CARD_LIST, continueOptions, favoritesOptions, historyOptions, featuredOptions, genreRowOptions, latestOptions, librariesOptions, similarOptions, topRatedOptions, episodesAfter, episodesOptions, firstEpisodeOptions, FRESH_ITEM_MS, HERO_MAX_WIDTH, idOf, itemImageInfos, itemOptions, keys, type KeyName, nameOf, nextUpOptions, SEARCH_MIN_LENGTH, SEARCH_INDEX_FRESH_MS, searchIndexOptions, searchRelationsOptions, searchResults, seasonsOptions, orderSeasons } from '@zontv/core'
import { askNow, queryClient } from './queryClient'
import { getApi, userId, viewer } from './session'
import { PORTRAIT_PHONE } from './useMediaQuery'

/**
 * A list's pictures: one of each kind a card shows (core's), not every backdrop and blurhash,
 * which are a fifth to a third of the answer and which nothing here shows. Not for the hero's
 * picks: choosing among a title's backdrops needs them all.
 */
/** What a row of cards asks for of each title (core's, shared with the TV and the server). */
export { CARD_FIELDS, CARD_LIST }

/** After watching: everything that shows progress or what comes next is asked again (core's, shared with the app). */
export { refreshWatchState } from '@zontv/core'

/** What a title added to My list or taken off it changes: its own mark, and the list. Nothing else. */
const FAVOURITE = new Set<KeyName>(['favorites', 'item'])
export function refreshFavourites(qc: QueryClient): Promise<void> {
  return qc.invalidateQueries({ predicate: (query) => FAVOURITE.has(nameOf(query)) })
}


/**
 * What to watch next, in one row: titles in progress and each show's next episode, one entry per
 * show, the most recently watched first. A show's next episode counts from when any of its
 * episodes was last watched, so it sits where that show was left off.
 */
/** `enabled`: Home holds it back until the server's home feed has been asked (useHomeFeed). */
export function useContinueWatching({ enabled = true }: { enabled?: boolean } = {}) {
  // Core's, shared with the app: the shows taken out stay out, each recent show's next episode
  // is found with a few lean requests, and a page left behind calls its requests off.
  const core = continueOptions(viewer, undefined, { fields: CARD_FIELDS })
  return useQuery({
    enabled,
    ...core,
    // The ZonTV server's, from its own watch record (the same row, in one request), else core's.
    queryFn: async (context) => (await fromServer<BaseItemDto[]>('/zontv/continue', context.signal)) ?? core.queryFn(context),
    // Watched on the TV meanwhile: back on this tab after a while, the row catches up. Not after
    // every glance away: working it out takes a couple of dozen requests.
    refetchOnWindowFocus: true,
  })
}

/**
 * The episodes after this one, for a glance at what comes next: core's episodesAfter, the
 * player's next and those after it. Shared with `prefetchQuery`, so a card can load them while
 * the pointer is on it and open at its full size.
 */
export function upcomingEpisodesQuery(episode: BaseItemDto | undefined, count = 3) {
  const seriesId = episode?.Type === 'Episode' ? episode.SeriesId : undefined
  return queryOptions({
    queryKey: keys.upcoming(episode?.Id, count),
    enabled: !!seriesId,
    // A peek closed first cancels it.
    queryFn: ({ signal }) => episodesAfter(viewer(), episode!, { count, signal, fields: [ItemFields.Overview] }),
  })
}

export function useUpcomingEpisodes(episode: BaseItemDto | undefined, count = 3) {
  return useQuery(upcomingEpisodesQuery(episode, count))
}

export function useLibraries({ enabled = true }: { enabled?: boolean } = {}) {
  return useQuery({ ...librariesOptions(viewer), enabled })
}

/** A library's newest, for its row on Home (asked for all of them at once there). */
export function latestQuery(parentId: string) {
  return queryOptions(latestOptions(viewer, parentId))
}

/** A handful of random movies/series with backdrops, used for the hero billboard; stays put for the session. */
export function useFeatured({ enabled = true }: { enabled?: boolean } = {}) {
  return useQuery({ ...featuredOptions(viewer), enabled })
}

export function useItem(itemId: string | undefined) {
  return useQuery(itemQuery(itemId))
}

/** One title with what the app shows of it, the viewer's progress in it included. */
export function itemQuery(itemId: string | undefined) {
  return queryOptions({ ...itemOptions(viewer, itemId), enabled: !!itemId })
}

/** Titles like one: the ZonTV server's (TMDB's picks, then shared genres), else Jellyfin's. */
export function similarQuery(itemId: string | undefined) {
  const core = similarOptions(viewer, itemId)
  return queryOptions({
    ...core,
    queryFn: async (context) => (await fromServer<BaseItemDto[]>(`/zontv/similar/${itemId}`, context.signal)) ?? core.queryFn(context),
    enabled: !!itemId,
  })
}

export function useSimilar(itemId: string | undefined) {
  return useQuery(similarQuery(itemId))
}

/**
 * The ten best-rated films or shows, for Home's Top 10. A title kept in two libraries (the German
 * and the English version) counts once: the first, the main library's.
 */
export function topRatedQuery(type: 'movie' | 'series') {
  return queryOptions(topRatedOptions(viewer, type))
}

/**
 * From the ZonTV server where it answers (its catalogue and watch record, in Jellyfin's shape),
 * else undefined: a server without it (the dev server, one not caught up yet) leaves the ask to
 * Jellyfin, as before.
 */
async function fromServer<T>(path: string, signal?: AbortSignal): Promise<T | undefined> {
  try {
    const res = await fetch(path, { headers: { Authorization: getApi().authorizationHeader }, signal })
    if (!res.ok || !res.headers.get('content-type')?.includes('json')) return undefined
    return (await res.json()) as T
  } catch (err) {
    if (signal?.aborted) throw err
    return undefined
  }
}

export function useSeasons(seriesId: string | undefined) {
  const core = seasonsOptions(viewer, seriesId)
  return useQuery({
    ...core,
    queryFn: async (context) => {
      const ours = await fromServer<BaseItemDto[]>(`/zontv/shows/${seriesId}/seasons`, context.signal)
      return ours ? orderSeasons(ours) : core.queryFn(context)
    },
    enabled: !!seriesId,
  })
}

/**
 * The episode to watch next in one series, if any: one in progress, or the one after the last
 * watched (core's rule). One query for the Play label and for what Play starts (resolvePlayable),
 * so both ask with the same fields under the one key.
 */
function seriesNextUpQuery(seriesId: string | undefined) {
  const core = nextUpOptions(viewer, seriesId, undefined, { fields: CARD_FIELDS })
  return queryOptions({
    ...core,
    // The ZonTV server's answer where it gives one (null, nothing next, is one), else Jellyfin's.
    queryFn: async (context) => {
      const ours = await fromServer<BaseItemDto | null>(`/zontv/shows/${seriesId}/next`, context.signal)
      return ours !== undefined ? ours : core.queryFn(context)
    },
  })
}

/** Where a show's Play starts with nothing next up: the server's answer, else core's from Jellyfin. */
function firstEpisodeQuery(seriesId: string | undefined) {
  const core = firstEpisodeOptions(viewer, seriesId)
  return queryOptions({
    ...core,
    queryFn: async (context) => {
      const ours = await fromServer<BaseItemDto | null>(`/zontv/shows/${seriesId}/first`, context.signal)
      return ours !== undefined ? ours : core.queryFn(context)
    },
  })
}

export function useSeriesNextUp(seriesId: string | undefined) {
  return useQuery({ ...seriesNextUpQuery(seriesId), enabled: !!seriesId, refetchOnWindowFocus: true })
}

export function episodesQuery(seriesId: string | undefined, seasonId: string | undefined) {
  // Core's, with the descriptions, but only a card's pictures: one still, or for an episode
  // without one its show's thumb or backdrop, which is all the list shows. Not `lean`: the web's
  // list shows the stills and descriptions. The ZonTV server answers the same, where it can.
  const core = episodesOptions(viewer, seriesId, seasonId, undefined, { images: 'card' })
  return queryOptions({
    ...core,
    queryFn: async (context) =>
      (await fromServer<BaseItemDto[]>(`/zontv/shows/${seriesId}/episodes?seasonId=${seasonId}`, context.signal)) ?? core.queryFn(context),
    refetchOnWindowFocus: true,
    enabled: !!seriesId && !!seasonId,
  })
}

export function useEpisodes(seriesId: string | undefined, seasonId: string | undefined) {
  return useQuery(episodesQuery(seriesId, seasonId))
}

/** The episode to start when pressing Play on a series: next up, else the first episode. */
export async function resolvePlayable(item: BaseItemDto): Promise<BaseItemDto | undefined> {
  if (item.Type !== 'Series') return item
  const seriesId = idOf(item)
  // Through the same query the Play label reads (useSeriesNextUp), so the episode that starts is
  // the one the button names, and a label asked a moment ago isn't asked again. Asked now
  // (askNow), as for a play's title: offline the cached answer, or a failure at once.
  const next = await askNow(queryClient, { ...seriesNextUpQuery(seriesId), staleTime: FRESH_ITEM_MS })
  if (next) return next
  // Nothing next (all watched, or never started): from the beginning (core's query, as the phone's).
  const first = await askNow(queryClient, { ...firstEpisodeQuery(seriesId), staleTime: FRESH_ITEM_MS })
  return first ?? undefined
}

export type BrowseType = 'all' | 'movie' | 'series'
export type BrowseSort = 'added' | 'rating' | 'year' | 'title'

/** A sort the page offers: an address can name anything. */
export const isBrowseSort = (value: string | null): value is BrowseSort => !!value && Object.hasOwn(SORTS, value)

const TYPES: Record<BrowseType, BaseItemKind[]> = {
  all: [BaseItemKind.Movie, BaseItemKind.Series],
  movie: [BaseItemKind.Movie],
  series: [BaseItemKind.Series],
}

const SORTS: Record<BrowseSort, { sortBy: ItemSortBy[]; sortOrder: SortOrder[] }> = {
  added: { sortBy: [ItemSortBy.DateCreated, ItemSortBy.SortName], sortOrder: [SortOrder.Descending, SortOrder.Ascending] },
  rating: { sortBy: [ItemSortBy.CommunityRating, ItemSortBy.SortName], sortOrder: [SortOrder.Descending, SortOrder.Ascending] },
  year: { sortBy: [ItemSortBy.PremiereDate, ItemSortBy.SortName], sortOrder: [SortOrder.Descending, SortOrder.Ascending] },
  title: { sortBy: [ItemSortBy.SortName], sortOrder: [SortOrder.Ascending] },
}

const PAGE_SIZE = 60

/** The catalogue, filtered and sorted, loaded a page at a time. */
export function useBrowse(type: BrowseType, genres: string[] | undefined, sort: BrowseSort, enabled = true, tags?: string[]) {
  return useInfiniteQuery({
    queryKey: keys.browse(type, genres, sort, tags),
    enabled,
    initialPageParam: 0,
    placeholderData: keepPreviousData,
    queryFn: async ({ pageParam }) => {
      const { data } = await getLibraryApi(getApi()).getItems({
        userId: userId(),
        recursive: true,
        includeItemTypes: TYPES[type],
        genres,
        tags,
        ...SORTS[sort],
        startIndex: pageParam,
        limit: PAGE_SIZE,
        fields: [ItemFields.PrimaryImageAspectRatio],
        // Posters only: the grid shows nothing else.
        enableImageTypes: [ImageType.Primary],
        imageTypeLimit: 1,
        enableTotalRecordCount: true,
      })
      return data
    },
    getNextPageParam: (last, pages) => {
      // A page that brought nothing ends it, whatever the count says (a library mid-scan can count
      // more than it returns): asking again from the same place would ask forever.
      if (!last.Items?.length) return undefined
      const loaded = pages.reduce((n, p) => n + (p.Items?.length ?? 0), 0)
      return loaded < (last.TotalRecordCount ?? 0) ? loaded : undefined
    },
  })
}

/** A shuffled row of one genre for the home screen; stays put for the session. */
export function genreRowQuery(variants: string[]) {
  return queryOptions(genreRowOptions(viewer, variants))
}

/** My list: the ZonTV server's, from its watch record, else core's from Jellyfin. */
export function favoritesQuery() {
  const core = favoritesOptions(viewer)
  return queryOptions({ ...core, queryFn: async (context) => (await fromServer<BaseItemDto[]>('/zontv/favorites', context.signal)) ?? core.queryFn(context) })
}

export function useFavorites({ enabled = true }: { enabled?: boolean } = {}) {
  return useQuery({ ...favoritesQuery(), enabled })
}

/** The titles watched, the latest first: the ZonTV server's, else core's from Jellyfin. */
export function historyQuery() {
  const core = historyOptions(viewer)
  return queryOptions({ ...core, queryFn: async (context) => (await fromServer<string[]>('/zontv/history', context.signal)) ?? core.queryFn(context) })
}

/**
 * Films and shows matching a search, best first. The server's own search only finds the name as
 * typed ("ant man" misses "Ant-Man"), so every title's name comes once, small, and the search
 * runs here, forgiving spaces, punctuation and slips (core's searchTitles).
 */
export function useSearch(term: string) {
  const asking = term.length >= SEARCH_MIN_LENGTH
  // The ZonTV server's search first: the same search, over the cast too, without every title
  // coming to the device. Where the server isn't ZonTV's, the device searches as before.
  const remote = useQuery({
    queryKey: keys.serverSearch(term),
    enabled: asking && !noServerSearch,
    staleTime: SEARCH_INDEX_FRESH_MS,
    placeholderData: keepPreviousData,
    retry: false,
    queryFn: async ({ signal }): Promise<{ named: BaseItemDto[]; related: BaseItemDto[] } | null> => {
      const res = await fetch(`/zontv/search?q=${encodeURIComponent(term)}`, { headers: { Authorization: getApi().authorizationHeader }, signal })
      if (res.status === 404 || !res.headers.get('content-type')?.includes('json')) {
        noServerSearch = true
        return null
      }
      if (!res.ok) throw new Error(`search ${res.status}`)
      return res.json()
    },
  })
  const local = noServerSearch || remote.data === null || remote.isError
  const titles = useQuery({ ...searchIndexOptions(viewer), enabled: asking && local })
  const relationsIndex = useQuery({ ...searchRelationsOptions(viewer), enabled: asking && local && !!titles.data })
  const found = useMemo(() => (local && titles.data ? searchResults(term, titles.data, relationsIndex.data) : undefined), [local, term, titles.data, relationsIndex.data])
  if (!local) return { ...remote, data: remote.data?.named, related: remote.data?.related }
  const settled = relationsIndex.data || relationsIndex.isError || relationsIndex.fetchStatus === 'paused'
  return { ...titles, data: found?.named, related: settled ? found?.related : undefined }
}

/** Set once the server has said it has no search of its own (not the ZonTV server). */
let noServerSearch = false

/** Episodes whose own name matches a search ("Dude Ranch"), with their show's. */
export function useEpisodeSearch(term: string) {
  return useQuery({
    queryKey: keys.searchEpisodes(term),
    enabled: term.length >= SEARCH_MIN_LENGTH,
    placeholderData: keepPreviousData,
    // A term typed past is no longer wanted: its scan of every episode is called off with it.
    queryFn: async ({ signal }) => {
      const { data } = await getLibraryApi(getApi()).getItems(
        {
          userId: userId(),
          recursive: true,
          searchTerm: term,
          includeItemTypes: [BaseItemKind.Episode],
          limit: 24,
          fields: [ItemFields.Overview],
          // A still each, or the show's thumb or backdrop: not every picture the show has.
          ...CARD_IMAGE_TYPES,
        },
        { signal },
      )
      return data.Items ?? []
    },
  })
}

/**
 * The hero art for a title, picked by shape (see pickHeroImage). The title's own data, where given,
 * names its backdrops and thumb already: one request less before the picture.
 */
export function useHeroImage(itemId: string | undefined, item?: BaseItemDto) {
  const width = heroArtWidth()
  return useQuery({
    queryKey: keys.heroImage(itemId, width),
    enabled: !!itemId,
    staleTime: Infinity,
    queryFn: async () => {
      const known = item?.Id === itemId ? imagesOf(item) : undefined
      const infos = known?.length ? known : await itemImageInfos(getApi(), itemId!)
      return (await pickHeroImage(itemId!, infos, width)) ?? null
    },
  })
}

/** The step hero widths are rounded up to (few cache entries), up to core's HERO_MAX_WIDTH, the phone's too. */
const HERO_STEP = 256

/**
 * As wide as a hero's art shows on this screen: the window's width, or wider where a 16:9 picture
 * covers a box taller than that (Home's hero is 80% of the window's height, half on a phone held
 * upright), at no more than 1.5 pixels per CSS pixel, as the art sits under a dimming fade.
 * A phone then takes about 1280px rather than 1920px.
 */
function heroArtWidth() {
  const tall = window.innerHeight * (window.matchMedia(PORTRAIT_PHONE).matches ? 0.52 : 0.8)
  const css = Math.max(window.innerWidth, (tall * 16) / 9)
  return Math.min(HERO_MAX_WIDTH, Math.ceil((css * Math.min(window.devicePixelRatio || 1, 1.5)) / HERO_STEP) * HERO_STEP)
}

/** A title's backdrops and thumb, as its data lists them. */
function imagesOf(item: BaseItemDto | undefined): ImageInfo[] {
  if (!item) return []
  const backdrops = (item.BackdropImageTags ?? []).map((tag, index): ImageInfo => ({ ImageType: ImageType.Backdrop, ImageTag: tag, ImageIndex: index }))
  const thumb: ImageInfo[] = item.ImageTags?.Thumb ? [{ ImageType: ImageType.Thumb, ImageTag: item.ImageTags.Thumb, ImageIndex: 0 }] : []
  return [...backdrops, ...thumb]
}
