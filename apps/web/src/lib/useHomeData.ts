import type { BaseItemDto } from '@jellyfin/sdk/lib/generated-client/models'
import { useQueries, useQuery, type UseQueryResult } from '@tanstack/react-query'
import { discoverPlan, forYou as forYouIds, genresOfTheDay, idOf, titleOf, watchedLast as lastWatched } from '@zontv/core'
import { useMemo } from 'react'
import { titlesQuery, useDiscover } from './discover'
import { useGenres } from './genres'
import { useHomeFeed } from './homeFeed'
import { genreRowQuery, historyQuery, latestQuery, similarQuery, topRatedQuery, useContinueWatching, useFavorites, useFeatured, useLibraries } from './queries'

/** A "Because you watched" row tops TMDB's few up with Jellyfin's own similar titles to this many. */
const BECAUSE_LENGTH = 16

/** What Home needs of each of a list of queries; kept as long as none of them changes (useQueries' combine). */
function rowStates<T>(results: UseQueryResult<T>[]) {
  // Fetching only as a failed row's Retry reads it: a healthy row's state stays the same through
  // a background refetch, so the rows built from these keep their arrays and don't lay out again.
  return results.map(({ data, isPending, isError, isFetching, error, refetch }) => ({ data, isPending, isError, isFetching: isError && isFetching, error, refetch }))
}
export type RowState<T> = ReturnType<typeof rowStates<T>>[number]

/**
 * What Home is built from, for the web's page and the TV's: the featured titles, Continue watching,
 * My list, a few genres of the day and each library's newest, each without what Continue watching
 * already shows, and whether the whole page failed or came back empty.
 */
export function useHomeData() {
  // The server's home feed first, where there is one: it fills the cache these read from.
  const feed = useHomeFeed()
  const ready = !feed.isPending
  const featured = useFeatured({ enabled: ready })
  const watching = useContinueWatching({ enabled: ready })
  const favorites = useFavorites({ enabled: ready })
  const libraries = useLibraries({ enabled: ready })
  const genres = useGenres({ enabled: ready })
  // Each row's cards are the same array until that row's titles change, so a query settling
  // elsewhere on the page doesn't build every card again (Card is memoised).
  const picked = useMemo(() => (genres.data ? genresOfTheDay(genres.data) : []), [genres.data])
  const genreRows = useQueries({ queries: picked.map((g) => genreRowQuery(g.variants)), combine: rowStates })
  const latest = useQueries({ queries: (libraries.data ?? []).map((lib) => latestQuery(idOf(lib))), combine: rowStates })
  const continuing = useMemo(() => (watching.isPending ? undefined : new Set(watching.data?.map(titleOf))), [watching.isPending, watching.data])
  const mine = useMemo(() => notContinuing(favorites.data, continuing), [favorites.data, continuing])
  const rows = useMemo(() => {
    // A title shows in one genre row only, the first that has it (a superhero film is sci-fi too).
    const shown = new Set<string>()
    return picked.map((genre, i) => {
      const items = notContinuing(genreRows[i]?.data, continuing)?.filter((item) => !shown.has(idOf(item)))
      for (const item of items ?? []) shown.add(idOf(item))
      return { genre, items, loading: !!genreRows[i]?.isPending || !continuing, query: genreRows[i] }
    })
  }, [picked, genreRows, continuing])
  const newest = useMemo(() => latest.map((query) => notContinuing(query.data, continuing)), [latest, continuing])
  // "Because you watched …": titles like the ones watched last, each row without what's watched
  // already or shown in the row before.
  const watchedLast = useMemo(() => lastWatched(watching.data), [watching.data])
  const discover = useDiscover({ enabled: ready })
  const tmdb = discover.data ?? undefined
  // Waiting for the file only as long as it takes: a server without one answers at once.
  const discoverSettled = !discover.isPending
  const similar = useQueries({ queries: watchedLast.map((title) => similarQuery(title.id)), combine: rowStates })
  const like = useQueries({ queries: watchedLast.map((title) => titlesQuery(`like:${title.id}`, tmdb?.like(title.id))), combine: rowStates })
  const because = useMemo(() => {
    const shown = new Set<string>()
    return watchedLast.map((title, i) => {
      // TMDB's picks first (what people who liked it liked), then Jellyfin's similar ones.
      const merged = [...(like[i]?.data ?? []), ...(similar[i]?.data ?? [])]
      const items = notContinuing(merged, continuing)
        ?.filter((item, at, all) => !shown.has(idOf(item)) && idOf(item) !== title.id && all.findIndex((o) => idOf(o) === idOf(item)) === at)
        .slice(0, BECAUSE_LENGTH)
      for (const item of items ?? []) shown.add(idOf(item))
      const waiting = !!similar[i]?.isPending || !discoverSettled || (!!tmdb?.like(title.id).length && !!like[i]?.isPending)
      return { title, items, loading: waiting || !continuing }
    })
  }, [watchedLast, similar, like, continuing, discoverSettled, tmdb])
  // Top 10: what's popular on TMDB now, from the library (it changes from day to day); the best
  // rated where the server has no discovery file.
  // Today's lists from the file, under the names the server's feed asked them by.
  const plan = useMemo(() => (tmdb ? discoverPlan(tmdb) : undefined), [tmdb])
  const popular = useQueries({
    queries: [titlesQuery('popular:movie', plan?.popular[0]?.ids), titlesQuery('popular:series', plan?.popular[1]?.ids)],
    combine: rowStates,
  })
  const rated = useQueries({
    queries: [{ ...topRatedQuery('movie'), enabled: discoverSettled && !tmdb }, { ...topRatedQuery('series'), enabled: discoverSettled && !tmdb }],
    combine: rowStates,
  })
  // For you: what's like this profile's watched titles and list (core's forYou, as the server's).
  const history = useQuery({ ...historyQuery(), enabled: ready && !!tmdb })
  const forYouList = useMemo(
    () => (tmdb && history.data && favorites.data && watching.data ? forYouIds(tmdb, history.data, favorites.data.map(idOf), watching.data.map(titleOf)) : undefined),
    [tmdb, history.data, favorites.data, watching.data],
  )
  const [forYouQuery] = useQueries({ queries: [titlesQuery('forYou', forYouList)], combine: rowStates })
  const forYou = useMemo(
    () => (tmdb && (forYouList === undefined || forYouList.length) ? { items: forYouQuery?.data, loading: !forYouList || !!forYouQuery?.isPending } : undefined),
    [tmdb, forYouList, forYouQuery],
  )
  const top = useMemo(
    () =>
      [0, 1].map((i) => {
        const source = tmdb ? popular[i] : rated[i]
        return { data: source?.data?.slice(0, 10), isPending: !discoverSettled || !!source?.isPending }
      }),
    [tmdb, popular, rated, discoverSettled],
  )
  // From the file: what came out lately, two themes of the day and a franchise of the day.
  const themeRows = useMemo(() => plan?.themes ?? [], [plan])
  const franchise = plan?.franchise
  const extra = useQueries({
    queries: [
      titlesQuery('fresh', plan?.fresh.ids),
      ...themeRows.map((r) => titlesQuery(r.name, r.ids)),
      titlesQuery(franchise?.name ?? 'franchise', franchise?.ids),
    ],
    combine: rowStates,
  })
  const discoverRows = useMemo(() => {
    if (!tmdb) return { fresh: undefined, themes: [], franchise: undefined }
    const row = (i: number) => ({ items: notContinuing(extra[i]?.data, continuing), loading: !!extra[i]?.isPending || !continuing })
    return {
      fresh: row(0),
      themes: themeRows.map((r, i) => ({ key: r.key, ...row(i + 1) })),
      franchise: franchise && { name: franchise.title, ...row(themeRows.length + 1) },
    }
  }, [tmdb, extra, continuing, themeRows, franchise])
  // Nothing the page is built from came (a server answering only errors, a full disk say), and
  // nothing kept from last time: one message and one retry for the page, not a blank under the bar.
  const down = [watching, libraries].every((q) => q.isError && !q.data)
  // Everything answered and no row has a title: an empty library, or a profile that sees none of
  // it. Said once, rather than a page with nothing under the bar.
  const settled = [watching, favorites, libraries, genres, ...genreRows, ...latest].every((q) => !q.isPending)
  const empty =
    settled &&
    [watching, favorites, libraries, genres].every((q) => !q.isError) &&
    !watching.data?.length &&
    !mine?.length &&
    rows.every((row) => !row.items?.length && !row.query?.isError) &&
    newest.every((items, i) => !items?.length && !latest[i]?.isError)

  return { featured, watching, favorites, libraries, mine, rows, newest, latest, down, empty, continuing, because, top, discoverRows, forYou }
}

/**
 * A row's titles without those in Continue watching, which show there only. Until that row has
 * loaded, none: a card would vanish from under the pointer once it does.
 */
function notContinuing(items: BaseItemDto[] | undefined, continuing: Set<string> | undefined) {
  return continuing && items?.filter((item) => !continuing.has(titleOf(item)))
}
