import type { BaseItemDto, UserConfiguration } from '@jellyfin/sdk/lib/generated-client/models'
import { onlineManager, queryOptions, useQueries, useQuery, type QueryClient, type UseQueryResult } from '@tanstack/react-query'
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
  meOptions,
  nextEpisodeOptions,
  nextUpOptions,
  pickFeatured,
  profilePrefsOptions,
  quietly,
  rememberTrackChoice,
  searchIndexOptions,
  searchRelationsOptions,
  seasonsOptions,
  segmentsOptions,
  setFavourite as saveFavourite,
  similarOptions,
  topRatedOptions,
  watchedLast,
  withTrackChoice,
  writeProfilePrefs,
  type ImageRole,
  type ProfilePrefs,
  type TrackChoice,
} from '@zontv/core'
import { useMemo } from 'react'
import { PixelRatio } from 'react-native'
import { getApi, setProfileLanguage, useSession, viewer } from './session'
import type { Words } from './words'

/**
 * The app's queries: core's, each with whose it is (`meta.owner`), so a 401 that settles after a
 * switch signs out only the profile it was for (queryClient.ts). The cache empties with every
 * switch, so a key without the profile in it is never another's.
 */

const useUser = () => useSession((s) => s.session?.userId)
const ownedBy = (user: string | undefined, enabled = true) => ({ meta: { owner: user }, enabled: enabled && !!user })

/** Asks the server now, for the start of a play: core's askNow. */
export const askNow = <T,>(client: QueryClient, options: AskedQuery<T>): Promise<T> => askNowIn(client, options, onlineManager.isOnline())

export const itemQuery = (id: string | null | undefined, user: string | undefined) => queryOptions({ ...itemOptions(viewer, id, user), meta: { owner: user } })
export const meQuery = (user: string | undefined) => queryOptions({ ...meOptions(getApi, user), meta: { owner: user } })
export const prefsQuery = (user: string | undefined) => queryOptions<ProfilePrefs>({ ...profilePrefsOptions(viewer, user), meta: { owner: user } })

export function useItem(id: string | undefined) {
  const user = useUser()
  return useQuery({ ...itemQuery(id, user), ...ownedBy(user, !!id) })
}
export function useMe() {
  const user = useUser()
  return useQuery({ ...meQuery(user), ...ownedBy(user) })
}
export function usePrefs() {
  const user = useUser()
  return useQuery({ ...prefsQuery(user), ...ownedBy(user) })
}
export function useFavorites() {
  const user = useUser()
  return useQuery({ ...favoritesOptions(viewer), ...ownedBy(user) })
}
export function useSimilar(id: string | undefined) {
  const user = useUser()
  return useQuery({ ...similarOptions(viewer, id), ...ownedBy(user, !!id) })
}
export function useSeasons(seriesId: string | undefined) {
  const user = useUser()
  return useQuery({ ...seasonsOptions(viewer, seriesId, user), ...ownedBy(user, !!seriesId) })
}
export function useEpisodes(seriesId: string | undefined, seasonId: string | undefined) {
  const user = useUser()
  return useQuery({ ...episodesOptions(viewer, seriesId, seasonId, user, { images: 'card' }), ...ownedBy(user, !!seriesId && !!seasonId) })
}
export function useNextUp(seriesId: string | undefined) {
  const user = useUser()
  return useQuery({ ...nextUpOptions(viewer, seriesId, user), ...ownedBy(user, !!seriesId) })
}
export function useFirstEpisode(seriesId: string | undefined, enabled: boolean) {
  const user = useUser()
  return useQuery({ ...firstEpisodeOptions(viewer, seriesId, user), ...ownedBy(user, enabled && !!seriesId) })
}
export function useSegments(itemId: string | undefined) {
  const user = useUser()
  return useQuery({ ...segmentsOptions(getApi, itemId, user), ...ownedBy(user, !!itemId) })
}
export function useEpisodeAfter(item: BaseItemDto | undefined) {
  const user = useUser()
  return useQuery({ ...nextEpisodeOptions(viewer, item, user, { fields: CARD_FIELDS }), ...ownedBy(user, item?.Type === 'Episode' && !!item.SeriesId) })
}
export function useSearchIndex() {
  const user = useUser()
  return useQuery({ ...searchIndexOptions(viewer, user), ...ownedBy(user) })
}
export function useSearchRelations(enabled: boolean) {
  const user = useUser()
  return useQuery({ ...searchRelationsOptions(viewer, user), ...ownedBy(user, enabled) })
}

const states = <T,>(results: UseQueryResult<T>[]) => results.map(({ data, isPending }) => ({ data, isPending }))

/** Home, as the web's TV layout: what to go on with, My list, what's like the last one watched, the best rated, genres of the day and each library's newest. */
export function useHome(t: Words) {
  const user = useUser()
  const on = ownedBy(user)
  const featured = useQuery({ ...featuredOptions(viewer), ...on })
  const watching = useQuery({ ...continueOptions(viewer, user, { fields: CARD_FIELDS }), ...on })
  const favorites = useFavorites()
  const libraries = useQuery({ ...librariesOptions(viewer), ...on })
  const genres = useQuery({ ...genresOptions(viewer), ...on })
  const picked = useMemo(() => (genres.data ? genresOfTheDay(genres.data) : []), [genres.data])
  const last = useMemo(() => watchedLast(watching.data), [watching.data])
  const genreRows = useQueries({ queries: picked.map((g) => ({ ...genreRowOptions(viewer, g.variants), ...on })), combine: states })
  const like = useQueries({ queries: last.map((title) => ({ ...similarOptions(viewer, title.id), ...on })), combine: states })
  const top = useQueries({ queries: (['movie', 'series'] as const).map((kind) => ({ ...topRatedOptions(viewer, kind), ...on })), combine: states })
  const latest = useQueries({ queries: (libraries.data ?? []).map((lib) => ({ ...latestOptions(viewer, idOf(lib)), ...on })), combine: states })

  const rows = useMemo(
    () => homeRows(t, { watching, favorites, last, like, genres: picked, genreRows, top, libraries: libraries.data ?? [], latest }),
    [t, watching, favorites, last, like, picked, genreRows, top, libraries.data, latest],
  )

  return {
    featured: featured.data?.[0],
    featuredPending: featured.isPending,
    rows,
    /** Nothing the page is built from came. */
    error: watching.error && libraries.error && !watching.data && !libraries.data ? watching.error : undefined,
    retry: () => void Promise.all([featured.refetch(), watching.refetch(), libraries.refetch(), favorites.refetch(), genres.refetch()]),
  }
}

/** Films or Shows: the newest, the best rated, then a row per genre. */
export function useBrowse(kind: 'movie' | 'series', t: Words) {
  const user = useUser()
  const genres = useQuery({ ...genresOptions(viewer), ...ownedBy(user) })
  const asks = useMemo(() => browseAsks(kind, genres.data, t), [genres.data, kind, t])
  const results = useQueries({ queries: asks.map((ask) => ({ ...browseRowOptions(viewer, kind, ask, user), ...ownedBy(user) })) })
  return {
    featured: pickFeatured(results[0]?.data),
    featuredPending: !!results[0]?.isPending,
    rows: browseRows(asks, results),
    error: results[0]?.data ? undefined : results[0]?.error,
    retry: () => void Promise.all([genres.refetch(), ...results.map((r) => r.refetch())]),
  }
}

/** A picture for a role, shown `points` wide, with its blurhash for while it loads. */
export function artwork(item: BaseItemDto, role: ImageRole, points: number): { uri: string; blurhash?: string } | undefined {
  const image = imageFor(item, role)
  if (!image || !useSession.getState().session) return undefined
  return { uri: artworkUrl(getApi(), image, imageWidth(points, PixelRatio.get())), blurhash: blurHashOf(item, image) }
}

export async function setFavourite(client: QueryClient, item: BaseItemDto, favourite: boolean): Promise<void> {
  await saveFavourite(viewer(), item, favourite)
  void client.invalidateQueries({ queryKey: keys.favorites() })
  void client.invalidateQueries({ queryKey: keys.item.all() })
}

/** The tracks last chosen in a show, from the profile: chosen on the web or the phone, they hold here too. */
export async function rememberedTracks(client: QueryClient, seriesId: string | null | undefined): Promise<TrackChoice> {
  if (!seriesId) return {}
  try {
    return (await askNow(client, prefsQuery(viewer().userId))).tracks[seriesId] ?? {}
  } catch {
    return {}
  }
}
export function rememberTracks(client: QueryClient, seriesId: string | null | undefined, change: TrackChoice): void {
  if (!seriesId) return
  client.setQueryData(prefsQuery(viewer().userId).queryKey, (prefs) => withTrackChoice(prefs, seriesId, change))
  void rememberTrackChoice(viewer(), seriesId, change).catch(quietly('remembering the tracks'))
}

/** Changes ZonTV's own settings on the profile, shown at once and taken back if they don't save. */
export async function savePrefs(client: QueryClient, shown: Partial<ProfilePrefs>, changes: Record<string, string>): Promise<void> {
  const { queryKey } = prefsQuery(viewer().userId)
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

/** The profile's language from its settings on the server: chosen on any device, it holds on all. */
export async function loadProfileLanguage(client: QueryClient): Promise<void> {
  const session = useSession.getState().session
  if (!session) return
  try {
    setProfileLanguage(session.userId, (await askNow(client, prefsQuery(session.userId))).language)
  } catch {
    // Kept as it was.
  }
}
