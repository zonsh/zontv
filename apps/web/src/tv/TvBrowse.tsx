import type { BaseItemDto } from '@jellyfin/sdk/lib/generated-client/models'
import { BaseItemKind, ItemSortBy, SortOrder } from '@jellyfin/sdk/lib/generated-client/models'
import { getLibraryApi } from '@jellyfin/sdk/lib/utils/api/library-api'
import { useQueries } from '@tanstack/react-query'
import { Heading } from '@zonsh/ui'
import { useMemo } from 'react'
import { useSearchParams } from 'react-router'
import { useT } from '../i18n'
import { genreName } from '../lib/format'
import { useGenres, type Genre } from '../lib/genres'
import { CARD_LIST, useFavorites } from '../lib/queries'
import { getApi, useSession } from '../lib/session'
import { TvRowsPage, type RowSpec } from './TvRowsPage'

const ROW_SIZE = 20
/** How many genres a type's page lists, the largest first. */
const GENRES = 8
/** A grid's line on My list: as many cards as fit across the screen. */
const PER_LINE = 5

type Kind = 'movie' | 'series'

interface Ask {
  key: string
  title: string
  sortBy: ItemSortBy[]
  sortOrder?: SortOrder[]
  genres?: string[]
}

/** Films or Shows on a TV: the newest at the top, then the best rated, then a row per genre. */
export function TvBrowse() {
  const t = useT()
  const [params] = useSearchParams()
  const kind: Kind = params.get('type') === 'series' ? 'series' : 'movie'
  const user = useSession((s) => s.session?.userId)
  const genres = useGenres()

  const asks = useMemo<Ask[]>(() => {
    const count = (g: Genre) => (kind === 'movie' ? g.movies : g.shows)
    const largest = [...(genres.data ?? [])].filter((g) => count(g) >= 6).sort((a, b) => count(b) - count(a)).slice(0, GENRES)
    return [
      { key: 'added', title: t.tv.recentlyAdded, sortBy: [ItemSortBy.DateCreated], sortOrder: [SortOrder.Descending] },
      { key: 'rated', title: t.tv.topRated, sortBy: [ItemSortBy.CommunityRating], sortOrder: [SortOrder.Descending] },
      ...largest.map((g) => ({ key: `genre:${g.name}`, title: genreName(g.name, t), sortBy: [ItemSortBy.Random], genres: g.variants })),
    ]
  }, [genres.data, kind, t])

  const results = useQueries({
    queries: asks.map((ask) => ({
      queryKey: ['tv-browse', user, kind, ask.key],
      // The genre rows' shuffle stays put while the page is open and on coming back to it, a long
      // film later too.
      staleTime: ask.key.startsWith('genre:') ? 12 * 60 * 60_000 : 30 * 60_000,
      queryFn: async ({ signal }: { signal: AbortSignal }) => {
        const { data } = await getLibraryApi(getApi()).getItems(
          {
            userId: user,
            recursive: true,
            includeItemTypes: [kind === 'movie' ? BaseItemKind.Movie : BaseItemKind.Series],
            genres: ask.genres,
            sortBy: ask.sortBy,
            sortOrder: ask.sortOrder,
            limit: ROW_SIZE,
            ...CARD_LIST,
          },
          { signal },
        )
        return data.Items ?? []
      },
    })),
  })

  const rows: RowSpec[] = asks.map((ask, i) => ({ key: ask.key, title: ask.title, items: results[i]?.data, loading: !!results[i]?.isPending }))
  // A genre row can repeat the newest: shown once, where it comes first.
  const seen = new Set<string>()
  for (const row of rows) {
    if (!row.key.startsWith('genre:') || !row.items) continue
    row.items = row.items.filter((item) => !seen.has(item.Id!))
    row.items.forEach((item) => seen.add(item.Id!))
  }
  const featured = pickFeatured(results[0]?.data)
  return (
    <TvRowsPage
      key={kind}
      title={kind === 'movie' ? t.nav.movies : t.nav.shows}
      featured={featured}
      featuredPending={!!results[0]?.isPending}
      rows={rows}
      empty={<p className="text-26 text-muted-foreground">{t.tv.nothingHere}</p>}
    />
  )
}

/** One of the newest titles to show large: the first well rated one with art, else the first with art. */
const pickFeatured = (items: BaseItemDto[] | undefined) => {
  const art = items?.filter((item) => item.BackdropImageTags?.length)
  return art?.find((item) => (item.CommunityRating ?? 0) >= 7) ?? art?.[0] ?? items?.[0]
}

/** My list on a TV: every title on it, line by line. */
export function TvMyList() {
  const t = useT()
  const favorites = useFavorites()
  const items = favorites.data
  const rows: RowSpec[] = items
    ? Array.from({ length: Math.ceil(items.length / PER_LINE) }, (_, i) => ({
        key: `line:${i}`,
        title: i === 0 ? t.myList.title : undefined,
        items: items.slice(i * PER_LINE, (i + 1) * PER_LINE),
        loading: false,
      }))
    : [{ key: 'line:0', title: t.myList.title, items: undefined, loading: true }]
  return (
    <TvRowsPage
      title={t.myList.title}
      rows={rows}
      empty={
        <div className="max-w-[760px]">
          <Heading level={2} as="p">{t.myList.emptyTitle}</Heading>
          <p className="mt-4 text-22 leading-snug text-foreground-soft">{t.myList.emptyDescription}</p>
        </div>
      }
    />
  )
}
