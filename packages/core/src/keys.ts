/**
 * Every query's key, by name. Keys are matched by their first part (refreshing what shows what
 * was watched, keeping Home's rows), so a key typed out by hand in two places and renamed in one
 * would quietly stop matching; named here, a rename is a type error everywhere it's used.
 */
const key =
  <N extends string>(name: N) =>
  <A extends readonly unknown[]>(...args: A) =>
    [name, ...args] as const

/** An id as the server's DTOs carry it. */
type Id = string | null | undefined

/**
 * A key whose parts are fixed: the queries both clients ask, so one cache entry has one shape
 * everywhere. The phone ends each with the profile (`user`), whose cache it keeps on the device;
 * the web empties its cache with every switch instead, and passes `undefined` for it. Every part
 * is asked for, even one that's undefined: `['item', id]` and `['item', id, undefined]` are two
 * cache entries, and a short key read the wrong one (it stopped every play on the web once).
 * `.all()` is the prefix, for invalidating every query of that name.
 */
const typed = <N extends string, P extends readonly unknown[]>(name: N) =>
  Object.assign((...parts: P) => [name, ...parts] as const, { all: () => [name] as const })

export const keys = {
  admin: key('admin'),
  artwork: key('artwork'),
  browse: key('browse'),
  continue: typed<'continue', [user: string | undefined]>('continue'),
  cultures: key('cultures'),
  episodes: typed<'episodes', [seriesId: Id, seasonId: Id, user: string | undefined]>('episodes'),
  favorites: key('favorites'),
  featured: key('featured'),
  firstEpisode: typed<'firstEpisode', [seriesId: Id, user: string | undefined]>('firstEpisode'),
  genreRow: key('genreRow'),
  genres: key('genres'),
  germanDubCount: key('germanDubCount'),
  germanDubEpisodes: key('germanDubEpisodes'),
  heroImage: key('heroImage'),
  identify: key('identify'),
  item: typed<'item', [itemId: Id, user: string | undefined]>('item'),
  latest: typed<'latest', [parentId: Id, user: string | undefined]>('latest'),
  libraryIds: key('libraryIds'),
  me: typed<'me', [user: string | undefined]>('me'),
  nextEpisode: typed<'nextEpisode', [itemId: Id, user: string | undefined]>('nextEpisode'),
  nextUp: typed<'nextUp', [seriesId: Id, user: string | undefined]>('nextUp'),
  profile: key('profile'),
  profilePrefs: typed<'profilePrefs', [user: string | undefined]>('profilePrefs'),
  publicUsers: key('publicUsers'),
  searchEpisodes: key('searchEpisodes'),
  searchIndex: typed<'searchIndex', [user: string | undefined]>('searchIndex'),
  searchRelations: typed<'searchRelations', [user: string | undefined]>('searchRelations'),
  seasons: typed<'seasons', [seriesId: Id, user: string | undefined]>('seasons'),
  segments: typed<'segments', [itemId: Id, user: string | undefined]>('segments'),
  serverName: key('serverName'),
  similar: key('similar'),
  topRated: key('topRated'),
  discover: key('discover'),
  homeFeed: key('homeFeed'),
  history: key('history'),
  serverSearch: key('serverSearch'),
  previews: key('previews'),
  push: key('push'),
  discoverRow: key('discoverRow'),
  upcoming: key('upcoming'),
  views: key('views'),
}

export type KeyName = keyof typeof keys

/** Which query a key belongs to. */
export const nameOf = (query: { queryKey: readonly unknown[] }) => query.queryKey[0] as KeyName
