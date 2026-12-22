import type { BaseItemDto } from '@jellyfin/sdk/lib/generated-client/models'
import { titlePage } from '@zontv/core'
import type { BrowseType } from './queries'

/** A title's own page, by its id. */
export const titlePath = (id: string | null | undefined) => `/title/${id}`

/** Where titles play: the route, the links and the checks for "in the player" all start from it. */
const WATCH = '/watch/'

/** The player's route, as App declares it. */
export const WATCH_ROUTE = `${WATCH}:id`

/** Where a title plays, by the item or its id. */
export const watchPath = (item: string | Pick<BaseItemDto, 'Id'>) => `${WATCH}${typeof item === 'string' ? item : item.Id}`

/** Whether a path is the player's. */
export const isWatchPath = (pathname: string) => pathname.startsWith(WATCH)

/** A title's page (core's titlePage): an episode opens its show, at the episode's season. */
export function detailsPath(item: BaseItemDto) {
  const { id, season } = titlePage(item)
  return season ? `${titlePath(id)}?season=${season}` : titlePath(id)
}

/**
 * The browse page, filtered: by type, by genre, or to the shows with German audio. Browse.tsx
 * reads these same parameters, so links say them only here.
 */
export function browsePath({ type, genre, dub }: { type?: Exclude<BrowseType, 'all'>; genre?: string; dub?: 'de' } = {}) {
  const params = new URLSearchParams()
  if (type) params.set('type', type)
  if (genre) params.set('genre', genre)
  if (dub) params.set('dub', dub)
  const query = params.toString()
  return query ? `/browse?${query}` : '/browse'
}

/** The search page; Search.tsx reads the term from this same `q`. */
export const SEARCH_PATH = '/search'

/** The search page for a term; without one, the empty page. */
export function searchPath(term?: string) {
  return term ? `${SEARCH_PATH}?q=${encodeURIComponent(term)}` : SEARCH_PATH
}
