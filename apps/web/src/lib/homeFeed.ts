import type { BaseItemDto } from '@jellyfin/sdk/lib/generated-client/models'
import { useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'
import {
  continueOptions,
  favoritesOptions,
  historyOptions,
  featuredOptions,
  genreRowOptions,
  genresOptions,
  keys,
  latestOptions,
  librariesOptions,
  readDiscover,
  similarOptions,
  titlesOptions,
  topRatedOptions,
  type DiscoverFile,
  type Genre,
} from '@zontv/core'
import { getApi, viewer } from './session'

/** The ZonTV server's /zontv/home (apps/server): every answer Home needs, asked there at once. */
interface HomeFeed {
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

/**
 * Each answer into the cache under the key Home's own query has (core's options give both), so
 * those queries find it there and don't ask. Rows that stay put for the session (the billboard,
 * the genres of the day) keep what they show already.
 */
function seed(qc: QueryClient, feed: HomeFeed) {
  const put = (key: readonly unknown[], data: unknown, keep = false) => {
    if (data === undefined || (keep && qc.getQueryData(key) !== undefined)) return
    qc.setQueryData(key, data)
  }
  put(continueOptions(viewer, undefined).queryKey, feed.continue)
  put(librariesOptions(viewer).queryKey, feed.libraries)
  put(favoritesOptions(viewer).queryKey, feed.favorites)
  put(historyOptions(viewer).queryKey, feed.history)
  put(featuredOptions(viewer).queryKey, feed.featured, true)
  put(genresOptions(viewer).queryKey, feed.genres)
  put(keys.discover(), feed.discover ? readDiscover(feed.discover) : null)
  for (const [id, data] of Object.entries(feed.latest)) put(latestOptions(viewer, id).queryKey, data)
  for (const row of feed.genreRows) put(genreRowOptions(viewer, row.variants).queryKey, row.data, true)
  for (const [id, data] of Object.entries(feed.similar)) put(similarOptions(viewer, id).queryKey, data)
  for (const row of feed.titles) put(titlesOptions(viewer, row.name, row.ids).queryKey, row.data, true)
  put(topRatedOptions(viewer, 'movie').queryKey, feed.topRated.movie, true)
  put(topRatedOptions(viewer, 'series').queryKey, feed.topRated.series, true)
}

/**
 * Home's answers in one request where the server is ZonTV's (a TV's browser pays for each request
 * it makes); settled at once (false) where it isn't, and Home asks Jellyfin row by row as before.
 * Once a session: after that each row keeps itself current.
 */
export function useHomeFeed() {
  const qc = useQueryClient()
  return useQuery({
    queryKey: keys.homeFeed(),
    staleTime: Infinity,
    gcTime: Infinity,
    retry: false,
    queryFn: async ({ signal }) => {
      try {
        const res = await fetch('/zontv/home', { headers: { Authorization: getApi().authorizationHeader }, signal })
        if (!res.ok || !res.headers.get('content-type')?.includes('json')) return false
        const feed = (await res.json()) as HomeFeed
        if (feed.version !== 1) return false
        seed(qc, feed)
        return true
      } catch (err) {
        if (signal.aborted) throw err
        return false
      }
    },
  })
}
