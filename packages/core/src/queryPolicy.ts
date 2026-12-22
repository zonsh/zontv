import { OfflineError, shouldRetry } from './errors'
import { nameOf, type KeyName } from './keys'

/**
 * Which queries change when something was watched, for both clients: the client invalidates them
 * by name (`nameOf(query)`), so the web and the app refresh the same set after playback, after
 * marking something watched, and when the app comes back to the front.
 */
export interface WatchStateKeys {
  /** What shows what was watched, and what comes next: asked again at once where it's on screen. */
  now: ReadonlySet<KeyName>
  /**
   * Lists whose cards carry the watched mark too, but which are costly to ask again (every loaded
   * page of the library, the search index): marked old, so they're asked again when next opened.
   */
  later: ReadonlySet<KeyName>
}

const NOW = new Set<KeyName>(['continue', 'episodes', 'item', 'latest', 'favorites', 'nextUp', 'seasons', 'upcoming'])
const LATER = new Set<KeyName>(['browse', 'similar', 'searchIndex', 'searchEpisodes'])

/** The queries to refresh after playback (or a title marked watched). */
export function afterPlayback(): WatchStateKeys {
  return { now: NOW, later: LATER }
}

/**
 * A query cache as far as refreshWatchState needs it: React Query's QueryClient is one, and core
 * takes no React Query of its own.
 */
export interface InvalidatesQueries {
  invalidateQueries(filters: { predicate: (query: { queryKey: readonly unknown[] }) => boolean; refetchType?: 'none' }): Promise<void>
}

/** After playback (or a title marked watched): what shows progress is asked again, the costly lists when next opened. */
export async function refreshWatchState(qc: InvalidatesQueries): Promise<void> {
  const { now, later } = afterPlayback()
  await Promise.all([
    qc.invalidateQueries({ predicate: (query) => now.has(nameOf(query)) }),
    qc.invalidateQueries({ predicate: (query) => later.has(nameOf(query)), refetchType: 'none' }),
  ])
}

/**
 * Both clients' query defaults: an answer counts as current for a minute, and a failure is asked
 * again once for a hiccup, never for an answer that won't change (signed out, not there).
 */
export const QUERY_DEFAULTS = { staleTime: 60_000, retry: shouldRetry }

/**
 * A query cache as far as askNow needs it: React Query's QueryClient is one, and core takes no
 * React Query of its own. Typed loosely, as each client's own options carry the answer's type.
 */
export interface AsksQueries {
  fetchQuery(options: { queryKey: readonly unknown[]; networkMode: 'always' }): Promise<unknown>
  getQueryData(queryKey: readonly unknown[]): unknown
}

/**
 * A query's options as askNow reads them: its key, the fetch its answer's type comes from, and how
 * old a cached answer may be to serve online without asking (a play's title, FRESH_ITEM_MS).
 */
export interface AskedQuery<T> {
  queryKey: readonly unknown[]
  queryFn?: ((context: never) => T | Promise<T>) | symbol
  staleTime?: unknown
}

/**
 * Asks the server now, for the start of a play, in both clients: online, a fetch whatever the
 * network mode (`online`: the client's onlineManager.isOnline()); offline, the cached answer, or
 * a failure at once where there's none. networkMode 'always' alone isn't enough: where a screen's
 * own query has a refetch paused for the network (a stale title, offline), fetchQuery hands back
 * that paused fetch, whatever its options, and the play would wait for the network with no word why.
 */
export function askNow<T>(client: AsksQueries, options: AskedQuery<T>, online: boolean): Promise<T> {
  if (online) return client.fetchQuery({ ...options, networkMode: 'always' }) as Promise<T>
  const cached = client.getQueryData(options.queryKey) as T | undefined
  return cached === undefined ? Promise.reject(new OfflineError()) : Promise.resolve(cached)
}
