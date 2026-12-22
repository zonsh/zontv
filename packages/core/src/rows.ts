import { BaseItemKind, ItemSortBy, SortOrder, type BaseItemDto } from '@jellyfin/sdk/lib/generated-client/models'
import { getLibraryApi } from '@jellyfin/sdk/lib/utils/api/library-api'
import type { Viewer } from './episodes'
import { CARD_LIST, titleOf, type Genre } from './home'
import { idOf } from './ids'
import { keys } from './keys'

/** How the native apps (Apple TV, phone and tablet) put a page of rows together from home.ts's queries. */

/** A row of titles on a page. */
export interface RowData {
  key: string
  title: string
  items: BaseItemDto[] | undefined
  loading: boolean
}

/** A row's titles without those in Continue watching, which show there only. Until that row is in, none. */
export function notContinuing(items: BaseItemDto[] | undefined, continuing: ReadonlySet<string> | undefined): BaseItemDto[] | undefined {
  return continuing && items?.filter((item) => !continuing.has(titleOf(item)))
}

/** Rows where a title shows once, in the first of them that has it (a superhero film is sci-fi too). */
export function onceEach<R extends Pick<RowData, 'items'>>(rows: R[]): R[] {
  const seen = new Set<string>()
  return rows.map((row) => {
    const items = row.items?.filter((item) => !seen.has(idOf(item)))
    items?.forEach((item) => seen.add(idOf(item)))
    return { ...row, items }
  })
}

/** A title to show large: the first well rated one with a wide picture, else the first with one. */
export function pickFeatured(items: BaseItemDto[] | undefined): BaseItemDto | undefined {
  const art = items?.filter((item) => item.BackdropImageTags?.length)
  return art?.find((item) => (item.CommunityRating ?? 0) >= 7) ?? art?.[0] ?? items?.[0]
}

/** The rows a page draws: those with titles, or still waiting for them. */
export const shownRows = <R extends RowData>(rows: R[]): R[] => rows.filter((r) => r.loading || r.items?.length)

type Kind = 'movie' | 'series'
/** An answer as far as a row needs it: React Query's result is one. */
export interface Answer<T> {
  data: T | undefined
  isPending: boolean
}
type Titles = Answer<BaseItemDto[]>

/** The words of Home's and a browse page's rows. */
export interface RowWords {
  rows: { continueWatching: string; myList: string; because: (title: string) => string; top: (kind: Kind) => string; newIn: (library: string) => string }
  browse: { added: string; rated: string }
  genres: Record<string, string>
}

/**
 * Home's rows in their order: what to go on with, My list, what's like the titles watched last,
 * the best rated, genres of the day and each library's newest. What's being watched shows in the
 * first of them only.
 */
export function homeRows(
  t: RowWords,
  from: {
    watching: Titles
    favorites: Titles
    /** The titles watched last (watchedLast), and what's like each. */
    last: { id: string; name: string }[]
    like: Titles[]
    /** The genres of the day, and a row of each. */
    genres: Genre[]
    genreRows: Titles[]
    /** The best rated films, then shows. */
    top: Titles[]
    libraries: BaseItemDto[]
    latest: Titles[]
  },
): RowData[] {
  const { watching } = from
  const continuing = watching.isPending ? undefined : new Set(watching.data?.map(titleOf))
  const without = (query: Titles | undefined) => ({ items: notContinuing(query?.data, continuing), loading: !query || query.isPending || !continuing })
  const because = onceEach(from.last.map((title, i) => ({ key: `because:${title.id}`, title: t.rows.because(title.name), ...without(from.like[i]) })))
  const byGenre = onceEach(from.genres.map((genre, i) => ({ key: `genre:${genre.name}`, title: t.genres[genre.name] ?? genre.name, ...without(from.genreRows[i]) })))
  const best = (i: number, kind: Kind) => ({ key: `top:${kind}`, title: t.rows.top(kind), items: from.top[i]?.data, loading: !!from.top[i]?.isPending })
  return [
    { key: 'continue', title: t.rows.continueWatching, items: watching.data, loading: watching.isPending },
    { key: 'mine', title: t.rows.myList, ...without(from.favorites) },
    ...because.slice(0, 1),
    best(0, 'movie'),
    ...byGenre.slice(0, 2),
    ...because.slice(1),
    best(1, 'series'),
    ...byGenre.slice(2),
    ...from.libraries.map((library, i) => ({ key: `new:${idOf(library)}`, title: t.rows.newIn(library.Name ?? ''), ...without(from.latest[i]) })),
  ]
}

/** How many genres a type's page lists, the largest first, and from how many titles on. */
const BROWSE_GENRES = 8
const BROWSE_GENRE_MIN = 6
const BROWSE_LENGTH = 20

export interface BrowseAsk {
  key: string
  title: string
  sortBy: ItemSortBy
  /** The genre's names on the server; none: every genre. */
  genres?: string[]
}

/** How many titles of one kind a genre has. */
export const genreCount = (genre: Pick<Genre, 'movies' | 'shows'>, kind: Kind) => (kind === 'movie' ? genre.movies : genre.shows)

/** The rows of Films or Shows: the newest, the best rated, then one for each of the larger genres. */
export function browseAsks(kind: Kind, genres: Genre[] | undefined, t: RowWords, least = BROWSE_GENRE_MIN): BrowseAsk[] {
  const largest = [...(genres ?? [])].filter((g) => genreCount(g, kind) >= least).sort((a, b) => genreCount(b, kind) - genreCount(a, kind)).slice(0, BROWSE_GENRES)
  return [
    { key: 'added', title: t.browse.added, sortBy: ItemSortBy.DateCreated },
    { key: 'rated', title: t.browse.rated, sortBy: ItemSortBy.CommunityRating },
    ...largest.map((g) => ({ key: `genre:${g.name}`, title: t.genres[g.name] ?? g.name, sortBy: ItemSortBy.Random, genres: g.variants })),
  ]
}

/** One of those rows. A shuffled one stays put, a long film later too. */
export const browseRowOptions = (viewer: () => Viewer, kind: Kind, ask: BrowseAsk, user: string | undefined) => ({
  queryKey: keys.browse('row', kind, ask.key, user),
  staleTime: ask.genres ? 12 * 60 * 60_000 : 30 * 60_000,
  queryFn: async ({ signal }: { signal?: AbortSignal }): Promise<BaseItemDto[]> => {
    const { api, userId } = viewer()
    const { data } = await getLibraryApi(api).getItems(
      {
        userId,
        recursive: true,
        includeItemTypes: [kind === 'movie' ? BaseItemKind.Movie : BaseItemKind.Series],
        genres: ask.genres,
        sortBy: [ask.sortBy],
        sortOrder: [SortOrder.Descending],
        limit: BROWSE_LENGTH,
        ...CARD_LIST,
      },
      { signal },
    )
    return data.Items ?? []
  },
})

/** A page of rows for a type from its answers: a title in one genre's row only. */
export function browseRows(asks: BrowseAsk[], results: Titles[]): RowData[] {
  const rows: RowData[] = asks.map((ask, i) => ({ key: ask.key, title: ask.title, items: results[i]?.data, loading: !!results[i]?.isPending }))
  return [...rows.slice(0, 2), ...onceEach(rows.slice(2))]
}

export type BrowseSort = 'added' | 'rating' | 'year' | 'title'
export const BROWSE_SORTS: BrowseSort[] = ['added', 'rating', 'year', 'title']
const SORTS: Record<BrowseSort, { sortBy: ItemSortBy[]; sortOrder: SortOrder[] }> = {
  added: { sortBy: [ItemSortBy.DateCreated, ItemSortBy.SortName], sortOrder: [SortOrder.Descending, SortOrder.Ascending] },
  rating: { sortBy: [ItemSortBy.CommunityRating, ItemSortBy.SortName], sortOrder: [SortOrder.Descending, SortOrder.Ascending] },
  year: { sortBy: [ItemSortBy.ProductionYear, ItemSortBy.SortName], sortOrder: [SortOrder.Descending, SortOrder.Ascending] },
  title: { sortBy: [ItemSortBy.SortName], sortOrder: [SortOrder.Ascending] },
}
const PAGE = 60

/** The library, or one genre of it, a page at a time: for a grid that asks for more as it scrolls (React Query's infinite query). */
export const libraryPagesOptions = (viewer: () => Viewer, ask: { kind?: Kind; genres?: string[]; sort: BrowseSort }, user: string | undefined) => ({
  queryKey: keys.browse('pages', ask.kind, ask.genres?.join('|'), ask.sort, user),
  initialPageParam: 0,
  getNextPageParam: (last: { items: BaseItemDto[]; from: number; total: number }) => {
    const next = last.from + last.items.length
    return last.items.length && next < last.total ? next : undefined
  },
  queryFn: async ({ signal, pageParam }: { signal?: AbortSignal; pageParam: number }) => {
    const { api, userId } = viewer()
    const { data } = await getLibraryApi(api).getItems(
      {
        userId,
        recursive: true,
        includeItemTypes: ask.kind ? [ask.kind === 'movie' ? BaseItemKind.Movie : BaseItemKind.Series] : [BaseItemKind.Movie, BaseItemKind.Series],
        genres: ask.genres,
        ...SORTS[ask.sort],
        startIndex: pageParam,
        limit: PAGE,
        ...CARD_LIST,
      },
      { signal },
    )
    return { items: data.Items ?? [], from: pageParam, total: data.TotalRecordCount ?? 0 }
  },
})
