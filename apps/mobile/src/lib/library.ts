import type { BaseItemDto, UserConfiguration } from '@jellyfin/sdk/lib/generated-client/models'
import { infiniteQueryOptions, onlineManager, queryOptions, useInfiniteQuery, useQueries, useQuery, type QueryClient, type UseQueryResult } from '@tanstack/react-query'
import {
  artworkUrl,
  askNow as askNowIn,
  type AskedQuery,
  blurHashOf,
  browseAsks,
  browseRowOptions,
  browseRows,
  CARD_FIELDS,
  changedConfiguration,
  continueOptions,
  episodesOptions,
  favoritesOptions,
  featuredOptions,
  firstEpisodeOptions,
  genreRowOptions,
  genresOfTheDay,
  genresOptions,
  homeRows,
  idOf,
  imageFor,
  imageWidth,
  itemOptions,
  keys,
  latestOptions,
  librariesOptions,
  libraryPagesOptions,
  meOptions,
  profilePrefsOptions,
  nextEpisodeOptions,
  nextUpOptions,
  quietly,
  refreshWatchState,
  rememberTrackChoice,
  searchIndexOptions,
  searchRelationsOptions,
  seasonsOptions,
  segmentsOptions,
  removeFromContinue,
  setFavourite,
  setWatched,
  similarOptions,
  topRatedOptions,
  watchedLast,
  writeProfilePrefs,
  type BrowseSort,
  type ImageRole,
  type ProfilePrefs,
  type TrackChoice,
  withTrackChoice,
} from '@zontv/core'
import { useMemo } from 'react'
import { PixelRatio } from 'react-native'
import { getApi, setProfileLanguage, useSession, viewer } from './session'
import type { Words } from './words'

/** The signed-in profile, for query keys: one profile's answers are never another's. */
const useUser = () => useSession((s) => s.session?.userId)

/**
 * What every profile's query carries, in one place: its owner, so a 401 that settles after a
 * switch signs out only the profile it was for (queryClient.ts), and asked only while signed in.
 * The user goes last in the key besides. `enabled`: the query's own condition, if it has one.
 */
const ownedBy = (user: string | undefined, enabled = true) => ({ meta: { owner: user }, enabled: enabled && !!user })

/**
 * Asks the server now, for the start of a play: core's askNow (shared with the web), with the
 * phone's online state. Offline, the cached answer, or a failure at once where there's none.
 */
export function askNow<T>(client: QueryClient, options: AskedQuery<T>): Promise<T> {
  return askNowIn(client, options, onlineManager.isOnline())
}

/**
 * How long Home's rows stay in memory unused: a day, as long as their saved copy lasts
 * (queryClient's persistOptions), so a cold start can restore them. Everything else goes after
 * TanStack's five minutes: the search's whole library needn't sit in the phone's memory for a day.
 */
export const KEPT_FOR_MS = 24 * 60 * 60_000

/** What to go on with: core's Continue watching, as on the web (hidden shows stay hidden). */
export function useContinue() {
  const user = useUser()
  // Core's: not asked again each time the app comes back to the front. Home can be pulled down.
  return useQuery({ ...continueOptions(viewer, user, { fields: CARD_FIELDS }), ...ownedBy(user), gcTime: KEPT_FOR_MS })
}

/** My list, as the viewer's Jellyfin favourites. */
export function useFavorites() {
  const user = useUser()
  return useQuery({ ...favoritesOptions(viewer), ...ownedBy(user), gcTime: KEPT_FOR_MS })
}

/** Titles like one, by the server's own measure. */
export function useSimilar(itemId: string | undefined) {
  const user = useUser()
  return useQuery({ ...similarOptions(viewer, itemId), ...ownedBy(user, !!itemId) })
}

/** The library's genres, with how many titles each has. */
export function useGenres() {
  const user = useUser()
  return useQuery({ ...genresOptions(viewer), ...ownedBy(user) })
}

const states = <T,>(results: UseQueryResult<T>[]) => results.map(({ data, isPending }) => ({ data, isPending }))

/** Home: the titles to show large, and core's rows (homeRows), as the Apple TV app's. */
export function useHome(t: Words) {
  const user = useUser()
  const on = ownedBy(user)
  const featured = useQuery({ ...featuredOptions(viewer), ...on })
  const watching = useContinue()
  const favorites = useFavorites()
  const libraries = useQuery({ ...librariesOptions(viewer), ...on })
  const genres = useGenres()
  const picked = useMemo(() => (genres.data ? genresOfTheDay(genres.data) : []), [genres.data])
  const last = useMemo(() => watchedLast(watching.data), [watching.data])
  const genreRows = useQueries({ queries: picked.map((g) => ({ ...genreRowOptions(viewer, g.variants), ...on })), combine: states })
  const like = useQueries({ queries: last.map((title) => ({ ...similarOptions(viewer, title.id), ...on })), combine: states })
  const top = useQueries({ queries: (['movie', 'series'] as const).map((kind) => ({ ...topRatedOptions(viewer, kind), ...on })), combine: states })
  const latest = useQueries({ queries: (libraries.data ?? []).map((lib) => ({ ...latestOptions(viewer, idOf(lib)), ...on })), combine: states })
  const { data: continuing, isPending: waiting } = watching
  const { data: mine, isPending: mineWaiting } = favorites
  // Built again only when a row's own titles change: each row is drawn once for them.
  const rows = useMemo(
    () =>
      homeRows(t, {
        watching: { data: continuing, isPending: waiting },
        favorites: { data: mine, isPending: mineWaiting },
        last,
        like,
        genres: picked,
        genreRows,
        top,
        libraries: libraries.data ?? [],
        latest,
      }),
    [t, continuing, waiting, mine, mineWaiting, last, like, picked, genreRows, top, libraries.data, latest],
  )
  const asked = [featured, watching, favorites, libraries, genres]
  return {
    featured: featured.data,
    featuredPending: featured.isPending,
    rows,
    /** Nothing the page is built from came. */
    error: watching.error && libraries.error && !watching.data && !libraries.data ? watching.error : undefined,
    /** The pull: what can have changed. The featured titles and the shuffled rows stay for the session. */
    refresh: () => Promise.all([watching.refetch(), favorites.refetch(), libraries.refetch()]),
    retry: () => Promise.all(asked.map((q) => q.refetch())),
    retrying: asked.some((q) => q.isFetching),
  }
}

/** Films or Shows: core's rows for a type (the newest, the best rated, the larger genres). */
export function useBrowse(kind: 'movie' | 'series', t: Words) {
  const user = useUser()
  const genres = useGenres()
  const asks = useMemo(() => browseAsks(kind, genres.data, t, 3), [genres.data, kind, t])
  const results = useQueries({ queries: asks.map((ask) => ({ ...browseRowOptions(viewer, kind, ask, user), ...ownedBy(user) })), combine: states })
  const newest = useQuery({ ...browseRowOptions(viewer, kind, asks[0]!, user), ...ownedBy(user) })
  const rows = useMemo(() => browseRows(asks, results), [asks, results])
  return {
    genres: genres.data,
    newest: newest.data,
    newestPending: newest.isPending,
    rows,
    error: newest.data ? undefined : newest.error,
    refresh: () => Promise.all([genres.refetch(), newest.refetch()]),
    retrying: newest.isFetching,
  }
}

/** The library or one genre of it as a grid, a page at a time. `genres`: the genre's names on the server; undefined: all. */
export function useLibraryPages(ask: { kind?: 'movie' | 'series'; genres?: string[]; sort: BrowseSort }, enabled = true) {
  const user = useUser()
  return useInfiniteQuery(infiniteQueryOptions({ ...libraryPagesOptions(viewer, ask, user), ...ownedBy(user, enabled) }))
}

export function useItem(itemId: string | undefined) {
  const user = useUser()
  return useQuery({ ...itemQuery(itemId, user), ...ownedBy(user, !!itemId) })
}

/** A title's query, shared by useItem and playback, which asks it fresh for where to resume. */
export function itemQuery(itemId: string | null | undefined, user: string | undefined) {
  return queryOptions({ ...itemOptions(viewer, itemId, user), meta: { owner: user } })
}

/** A show's seasons, specials last. */
export function useSeasons(seriesId: string | undefined) {
  const user = useUser()
  return useQuery({ ...seasonsOptions(viewer, seriesId, user), ...ownedBy(user, !!seriesId) })
}

/** One season's episodes, each with its still and what happens in it. */
export function useEpisodes(seriesId: string | undefined, seasonId: string | undefined) {
  const user = useUser()
  return useQuery({ ...episodesOptions(viewer, seriesId, seasonId, user, { images: 'card' }), ...ownedBy(user, !!seriesId && !!seasonId) })
}

/**
 * Where a show's Play starts when nothing is next up: its first regular episode, whichever season
 * is open (core's firstEpisode, as on the web). `enabled`: only once Next up has none to give.
 */
export function useFirstEpisode(seriesId: string | undefined, enabled: boolean) {
  const user = useUser()
  return useQuery({ ...firstEpisodeOptions(viewer, seriesId, user), ...ownedBy(user, enabled && !!seriesId) })
}

/** The episode a show goes on with: in progress, or the one after the last watched (core's rule, as on the web). */
export function useSeriesNextUp(seriesId: string | undefined) {
  const user = useUser()
  return useQuery({ ...nextUpOptions(viewer, seriesId, user), ...ownedBy(user, !!seriesId) })
}

/** A picture for a role, shown `points` wide: its address at this screen's density, and its blurhash to show while it loads. */
export function artwork(item: BaseItemDto, role: ImageRole, points: number): { uri: string; blurhash?: string } | undefined {
  const image = imageFor(item, role)
  if (!image || !useSession.getState().session) return undefined
  return { uri: artworkUrl(getApi(), image, imageWidth(points, PixelRatio.get())), blurhash: blurHashOf(item, image) }
}

// The audio and subtitles chosen per show live on the profile, where the web keeps them too
// (core's profilePrefs): a choice made in a browser holds on the phone, and the other way round.
// Read through profilePrefsQuery, so the player's settings and its tracks are one request. The
// client comes from the caller: queryClient.ts reads this file, so this one can't read it back.

export async function rememberedTracks(client: QueryClient, seriesId: string | null | undefined): Promise<TrackChoice> {
  if (!seriesId) return {}
  try {
    // Asked now (askNow): offline the cached settings, else no remembered choice, rather than a
    // play paused until the network is back.
    return (await askNow(client, profilePrefsQuery(viewer().userId))).tracks[seriesId] ?? {}
  } catch {
    return {}
  }
}

/**
 * Reads the profile's language from its ZonTV settings, which the web's Settings set: through
 * profilePrefsQuery, so the first play after it doesn't ask for the same settings again. Offline
 * or on an error the language stays as it was (the device's, or the last one read).
 */
export async function loadProfileLanguage(client: QueryClient): Promise<void> {
  const session = useSession.getState().session
  if (!session) return
  try {
    const { language } = await askNow(client, profilePrefsQuery(session.userId))
    setProfileLanguage(session.userId, language)
  } catch {
    // Kept as it was.
  }
}

/** Offline or on a server error the choice holds for this playback only: never an unhandled failure. */
export function rememberTracks(client: QueryClient, seriesId: string | null | undefined, change: TrackChoice): Promise<void> {
  if (!seriesId) return Promise.resolve()
  // The cached copy takes the choice at once: a retry reads it, and is never older than what was just chosen.
  client.setQueryData(profilePrefsQuery(viewer().userId).queryKey, (prefs) => withTrackChoice(prefs, seriesId, change))
  return rememberTrackChoice(viewer(), seriesId, change).catch(quietly('remembering the tracks'))
}

/** The intro, recap and credits the server knows of, for the player's Skip button. */
export function useSegments(itemId: string | undefined) {
  const user = useUser()
  return useQuery({ ...segmentsOptions(getApi, itemId, user), ...ownedBy(user, !!itemId) })
}

/**
 * Every title's name, small, for the search that runs on the device (core's, as the web's). Asked
 * as soon as the search opens, so it's in by the time a term is typed.
 */
export function useSearchIndex() {
  const user = useUser()
  return useQuery({ ...searchIndexOptions(viewer, user), ...ownedBy(user) })
}

/**
 * What each title is known by besides its name: a studio, a keyword, a rare word. `enabled`: once
 * a term is typed and the names are in, so on a slow line the names come first.
 */
export function useSearchRelations(enabled: boolean) {
  const user = useUser()
  return useQuery({ ...searchRelationsOptions(viewer, user), ...ownedBy(user, enabled) })
}

/** The profile's stored settings (skip intros, language …), as the web keeps them. */
export function useProfilePrefs() {
  const user = useUser()
  return useQuery({ ...profilePrefsQuery(user), ...ownedBy(user) })
}

/**
 * The profile's settings query, shared by useProfilePrefs and the remembered tracks, so a play
 * asks for them once. Current for a minute (the app's default): a choice made on another device
 * meanwhile shows with the next play after that.
 */
function profilePrefsQuery(user: string | undefined) {
  return queryOptions<ProfilePrefs>({ ...profilePrefsOptions(viewer, user), meta: { owner: user } })
}

/** The episode after this one, for the player's up-next card: the next of its kind, core's rule as on the web. */
export function useEpisodeAfter(item: BaseItemDto | undefined) {
  const user = useUser()
  const episode = item?.Type === 'Episode' && !!item.SeriesId
  return useQuery({ ...nextEpisodeOptions(viewer, item, user, { fields: CARD_FIELDS }), ...ownedBy(user, episode) })
}

/**
 * The profile as the server keeps it, for its Jellyfin settings: whether the next episode starts
 * on its own (EnableNextEpisodeAutoPlay), which every Jellyfin app follows.
 */
export function useMe() {
  const user = useUser()
  return useQuery({ ...meQuery(user), ...ownedBy(user) })
}

/** The profile's query, shared by useMe and playback's account limit, so a play asks for it once. */
export function meQuery(user: string | undefined) {
  return queryOptions({ ...meOptions(getApi, user), meta: { owner: user } })
}

/** On My list or off it, on every device; Home's row and the title's page follow. */
export async function changeFavourite(client: QueryClient, item: BaseItemDto, on: boolean): Promise<void> {
  await setFavourite(viewer(), item, on)
  await Promise.all([client.invalidateQueries({ queryKey: keys.favorites() }), client.invalidateQueries({ queryKey: keys.item.all() })])
}

/** Seen or not, on every device; what shows progress follows. */
export async function changeWatched(client: QueryClient, item: BaseItemDto, on: boolean): Promise<void> {
  await setWatched(viewer(), item, on)
  await refreshWatchState(client)
}

/** Out of Continue watching: gone from the row at once, and back if it didn't save. */
export async function takeOutOfContinue(client: QueryClient, item: BaseItemDto): Promise<void> {
  const { queryKey } = continueOptions(viewer, viewer().userId)
  client.setQueryData<BaseItemDto[]>(queryKey, (items) => items?.filter((i) => i.Id !== item.Id))
  try {
    await removeFromContinue(viewer(), item)
  } finally {
    await refreshWatchState(client)
  }
}

/** Changes ZonTV's own settings on the profile, shown at once and taken back if they don't save. */
export async function savePrefs(client: QueryClient, shown: Partial<ProfilePrefs>, changes: Record<string, string>): Promise<void> {
  const { queryKey } = profilePrefsQuery(viewer().userId)
  client.setQueryData(queryKey, (prefs) => prefs && { ...prefs, ...shown })
  try {
    await writeProfilePrefs(viewer(), changes)
  } finally {
    void client.invalidateQueries({ queryKey })
  }
}

/** Changes the profile's Jellyfin settings, which every Jellyfin app follows. */
export async function saveConfiguration(client: QueryClient, change: Partial<UserConfiguration>): Promise<void> {
  const { queryKey } = meQuery(viewer().userId)
  const { me, save } = changedConfiguration(client.getQueryData(queryKey), change)
  client.setQueryData(queryKey, me)
  try {
    await save(viewer())
  } finally {
    void client.invalidateQueries({ queryKey })
  }
}
