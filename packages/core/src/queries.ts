import type { Api } from '@jellyfin/sdk'
import type { BaseItemDto, ItemFields } from '@jellyfin/sdk/lib/generated-client/models'
import { getLibraryApi } from '@jellyfin/sdk/lib/utils/api/library-api'
import { getUserApi } from '@jellyfin/sdk/lib/utils/api/user-api'
import { CONTINUE_FRESH_MS, continueWatching, seriesNextUp } from './continueWatching'
import { fetchEpisodes, fetchSeasons, firstEpisode, nextInOrder, type Viewer } from './episodes'
import { keys } from './keys'
import { QUERY_DEFAULTS } from './queryPolicy'
import { fetchSearchIndex, fetchSearchRelations, SEARCH_INDEX_FRESH_MS } from './search'
import { fetchSegments } from './segments'

/**
 * Queries both clients ask the same way, for each to wrap in its own queryOptions (as
 * profilePrefsOptions): one key and one fetch, so a copy can't drift (one had stopped passing the
 * abort signal, and kept the profile five times longer). What's asked for is passed as a function,
 * called only when the query runs, since there's none before sign-in.
 */

/** One title with what the clients show of it, the viewer's progress in it included. */
export const itemOptions = (viewer: () => Viewer, itemId: string | null | undefined, user?: string) => ({
  queryKey: keys.item(itemId, user),
  queryFn: async ({ signal }: { signal?: AbortSignal }) => {
    const { api, userId } = viewer()
    return (await getLibraryApi(api).getItem({ itemId: itemId ?? '', userId }, { signal })).data
  },
})

/**
 * The signed-in profile as the server keeps it: its name and picture, its Jellyfin settings, and
 * the account's limit away from home, which a play's start reads from it. Current for the usual
 * minute, so a limit the admin changes reaches both clients alike.
 */
export const meOptions = (api: () => Api, user: string | undefined) => ({
  queryKey: keys.me(user),
  staleTime: QUERY_DEFAULTS.staleTime,
  queryFn: async ({ signal }: { signal?: AbortSignal }) => (await getUserApi(api()).getCurrentUser({ signal })).data,
})

/**
 * What to go on with: core's Continue watching, with `fields` on each card (each client's own).
 * Not asked again for CONTINUE_FRESH_MS: working it out takes a couple of dozen requests.
 */
export const continueOptions = (viewer: () => Viewer, user: string | undefined, { fields }: { fields?: ItemFields[] } = {}) => ({
  queryKey: keys.continue(user),
  staleTime: CONTINUE_FRESH_MS,
  queryFn: ({ signal }: { signal?: AbortSignal }) => continueWatching(viewer(), { signal, fields }),
})

/** A show's seasons, specials last (fetchSeasons). */
export const seasonsOptions = (viewer: () => Viewer, seriesId: string | null | undefined, user?: string) => ({
  queryKey: keys.seasons(seriesId, user),
  queryFn: ({ signal }: { signal?: AbortSignal }) => fetchSeasons(viewer(), seriesId ?? '', signal),
})

/** The episode a show goes on with: in progress, or the one after the last watched (seriesNextUp). */
export const nextUpOptions = (viewer: () => Viewer, seriesId: string | null | undefined, user?: string, { fields }: { fields?: ItemFields[] } = {}) => ({
  queryKey: keys.nextUp(seriesId, user),
  queryFn: ({ signal }: { signal?: AbortSignal }) => seriesNextUp(viewer(), seriesId ?? '', { signal, fields }),
})

/**
 * Where a show's Play starts when nothing is next up: its first regular episode (firstEpisode),
 * null for a show with none, so the answer is kept rather than asked again.
 */
export const firstEpisodeOptions = (viewer: () => Viewer, seriesId: string | null | undefined, user?: string) => ({
  queryKey: keys.firstEpisode(seriesId, user),
  queryFn: async ({ signal }: { signal?: AbortSignal }) => (await firstEpisode(viewer(), seriesId ?? '', { signal })) ?? null,
})

/**
 * One season's episodes (fetchEpisodes), `lean` or with a card's pictures, as each client lists
 * them. Asked again when a watch changes their progress (refreshWatchState).
 */
export const episodesOptions = (
  viewer: () => Viewer,
  seriesId: string | null | undefined,
  seasonId: string | null | undefined,
  user?: string,
  { lean, images }: { lean?: boolean; images?: 'card' } = {},
) => ({
  queryKey: keys.episodes(seriesId, seasonId, user),
  queryFn: ({ signal }: { signal?: AbortSignal }) => fetchEpisodes(viewer(), seriesId ?? '', seasonId ?? '', { signal, lean, images }),
})

/**
 * The episode after this one, for the player's up-next (nextInOrder): null for the last one, a
 * film or an episode of no known show. Not asked again while it's kept: the order of a show's
 * episodes doesn't change during a play (the two clients had drifted, one asking every minute).
 */
export const nextEpisodeOptions = (viewer: () => Viewer, item: BaseItemDto | undefined, user?: string, { fields }: { fields?: ItemFields[] } = {}) => ({
  queryKey: keys.nextEpisode(item?.Id, user),
  staleTime: Infinity,
  queryFn: ({ signal }: { signal?: AbortSignal }) => nextInOrder(viewer(), item ?? {}, { signal, fields }),
})

/** The intro, recap and credits the server knows of, for the player's Skip: they don't change. */
export const segmentsOptions = (api: () => Api, itemId: string | null | undefined, user?: string) => ({
  queryKey: keys.segments(itemId, user),
  staleTime: Infinity,
  queryFn: ({ signal }: { signal?: AbortSignal }) => fetchSegments(api(), itemId ?? '', signal),
})

/** Every title's name, small, for the search that runs on the device (fetchSearchIndex). */
export const searchIndexOptions = (viewer: () => Viewer, user?: string) => ({
  queryKey: keys.searchIndex(user),
  staleTime: SEARCH_INDEX_FRESH_MS,
  queryFn: ({ signal }: { signal?: AbortSignal }) => fetchSearchIndex(viewer(), signal),
})

/** What each title is known by besides its name (fetchSearchRelations), asked once the names are in. */
export const searchRelationsOptions = (viewer: () => Viewer, user?: string) => ({
  queryKey: keys.searchRelations(user),
  staleTime: SEARCH_INDEX_FRESH_MS,
  queryFn: ({ signal }: { signal?: AbortSignal }) => fetchSearchRelations(viewer(), signal),
})
