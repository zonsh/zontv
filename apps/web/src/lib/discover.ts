import { useQuery } from '@tanstack/react-query'
import { keys, readDiscover, titlesOptions, type Discover, type DiscoverFile } from '@zontv/core'
import { queryOptions } from '@tanstack/react-query'
import { getApi, viewer } from './session'

export type { Discover, ThemeKey } from '@zontv/core'

/**
 * What the server knows from TMDB, if it has the nightly discovery file: null where it doesn't
 * (a server without the job, any other Jellyfin), and Home shows the rows Jellyfin alone gives.
 */
export function useDiscover({ enabled = true }: { enabled?: boolean } = {}) {
  return useQuery({
    enabled,
    queryKey: keys.discover(),
    staleTime: 60 * 60_000,
    retry: false,
    queryFn: async ({ signal }): Promise<Discover | null> => {
      const res = await fetch('/discover.json', { headers: { Authorization: getApi().authorizationHeader }, signal })
      if (!res.ok) return null
      return readDiscover((await res.json()) as DiscoverFile)
    },
  })
}

/** A discovery row's titles, in its order, as this profile sees them (core's). */
export function titlesQuery(name: string, ids: string[] | undefined) {
  // A list known to be empty is answered already: only disabled, its row would seem to load for ever.
  return queryOptions({ ...titlesOptions(viewer, name, ids), enabled: !!ids?.length, ...(ids && !ids.length && { initialData: [] }) })
}
