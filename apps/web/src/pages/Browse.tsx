import {
  Button,
  Empty,
  EmptyDescription,
  EmptyMedia,
  EmptyTitle,
  Heading,
  NativeSelect,
  NativeSelectOption,
  Select,
  SelectContent,
  SelectItem,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
  ToggleGroup,
  ToggleGroupItem,
} from '@zonsh/ui'
import { FilmIcon } from 'licht-icons/react'
import { Fragment, useCallback, useMemo } from 'react'
import { useSearchParams } from 'react-router'
import { LoadError } from '../components/ErrorBoundary'
import { PosterGrid, PosterGridSkeleton } from '../components/PosterGrid'
import { GERMAN_DUB_TAG, useGermanDubCount } from '../lib/dubs'
import { genreVariants, useGenres } from '../lib/genres'
import { useT } from '../i18n'
import { genreName } from '../lib/format'
import { isBrowseSort, useBrowse, type BrowseSort, type BrowseType } from '../lib/queries'
import { FINE_POINTER, useMediaQuery } from '../lib/useMediaQuery'
import { PAGE_FOOT, PAGE_TOP } from '../lib/page'
import { useDocumentTitle } from '../lib/useDocumentTitle'

const TYPE_NAMES = { all: 'everything', movie: 'movies', series: 'shows' } as const satisfies Record<BrowseType, string>
const SORTS: BrowseSort[] = ['added', 'rating', 'year', 'title']
const ALL_GENRES = '__all'
/** The picker's entry for the shows with German audio (?dub=de), above the genres. */
const GERMAN_DUB = '__germanDub'
/** The genre picker's width: the rest of the row beside the order on a phone. */
const GENRE_WIDTH = 'min-w-0 grow sm:w-52 sm:grow-0'

export function Browse() {
  const t = useT()
  const [params, setParams] = useSearchParams()
  const asked = params.get('type')
  const type: BrowseType = asked === 'movie' || asked === 'series' ? asked : 'all'
  const askedSort = params.get('sort')
  const sort: BrowseSort = isBrowseSort(askedSort) ? askedSort : 'added'
  // Only shows have a dub to filter by; it and a genre are one choice in one picker.
  const dub = type !== 'movie' && params.get('dub') === 'de'
  const genre = dub ? undefined : (params.get('genre') ?? undefined)
  const heading = dub ? t.browse.germanDub : genre ? genreName(genre, t) : t.browse[TYPE_NAMES[type]]
  useDocumentTitle(heading)

  const genres = useGenres()
  const finePointer = useMediaQuery(FINE_POINTER)
  const variants = genre ? genreVariants(genres.data, genre) : undefined
  // A genre waits for the genre map, so merged variants (Sci-Fi → Science Fiction) are included.
  const browse = useBrowse(type, variants, sort, !genre || !!genres.data, dub ? [GERMAN_DUB_TAG] : undefined)
  const dubbed = useGermanDubCount(type !== 'movie')
  // The same array until a page comes, so the posters already there aren't built again. Each title
  // once: pages are asked by how many came before, and a title added to the library between two
  // pages (newest first) moves the next page back by one, so its first title is the last one's.
  const pages = browse.data?.pages
  const items = useMemo(() => {
    const seen = new Set<string>()
    return pages?.flatMap((p) => (p.Items ?? []).filter((i) => !!i.Id && !seen.has(i.Id) && !!seen.add(i.Id))) ?? []
  }, [pages])
  const total = browse.data?.pages[0]?.TotalRecordCount

  const update = (key: string, value: string | undefined, fallback: string) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev)
        if (!value || value === fallback) next.delete(key)
        else next.set(key, value)
        return next
      },
      { replace: true },
    )

  const { hasNextPage, isFetchingNextPage, fetchNextPage } = browse
  const loadMore = useCallback(() => {
    if (hasNextPage && !isFetchingNextPage) fetchNextPage()
  }, [hasNextPage, isFetchingNextPage, fetchNextPage])

  const countFor = (g: { movies: number; shows: number }) => (type === 'movie' ? g.movies : type === 'series' ? g.shows : g.movies + g.shows)
  const genreItems = [
    { value: ALL_GENRES, label: t.browse.allGenres },
    ...(type !== 'movie' && dubbed.data ? [{ value: GERMAN_DUB, label: t.browse.germanDub, count: dubbed.data }] : []),
    ...(genres.data ?? [])
      .filter((g) => countFor(g) > 0)
      // Below the dub entry, in the order of the names shown.
      .map((g) => ({ value: g.name, label: genreName(g.name, t), count: countFor(g) }))
      // In the order of the names shown: Komödie under K, not where Comedy would go.
      .sort((a, b) => a.label.localeCompare(b.label, t.locale)),
  ]
  const picked = dub ? GERMAN_DUB : (genre ?? ALL_GENRES)
  const pick = (value: string) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev)
        next.delete('genre')
        next.delete('dub')
        if (value === GERMAN_DUB) next.set('dub', 'de')
        else if (value !== ALL_GENRES) next.set('genre', value)
        return next
      },
      { replace: true },
    )

  const browseFailed = browse.isError && !items.length
  const genresFailed = !!genre && genres.isError && !genres.data
  const failed = browseFailed || genresFailed

  return (
    // On a phone the header is short: the posters start on the first screen.
    <main className={`px-6 sm:px-10 lg:px-16 ${PAGE_TOP} ${PAGE_FOOT}`}>
      {/* A new genre, dub or order changes the page in place, with no new heading to announce:
          what it shows now, said once the count is in. The order too, so a new order of the same
          titles is said. That it didn't load is LoadError's to say, as an alert itself. */}
      <p role="status" className="sr-only">
        {!failed && total != null ? `${heading}, ${t.browse.sorts[sort]}: ${t.browse.titles(total)}` : ''}
      </p>
      <header className="mb-6 sm:mb-10">
        <div className="flex items-baseline gap-3">
          <Heading level={2} as="h1">
            {heading}
          </Heading>
          {total != null && <span className="font-mono text-13 text-muted-foreground">{total}</span>}
        </div>
        {(genre || dub) && <p className="eyebrow mt-3">{t.browse[TYPE_NAMES[type]]}</p>}

        {/* Films or shows is the nav bar's choice; here only the genre and the order. */}
        {/* On a phone both are pickers, side by side on one line; wider, the orders are buttons. */}
        <div className="mt-4 flex items-center gap-2 sm:mt-8 sm:flex-wrap sm:gap-3">
          {/* The library's Select with a mouse; on phones and tablets the platform's own picker. */}
          {finePointer ? (
            <Select items={genreItems} value={picked} onValueChange={(v) => pick(v as string)}>
              <SelectTrigger aria-label={t.browse.genre} className={GENRE_WIDTH}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL_GENRES}>{t.browse.allGenres}</SelectItem>
                <SelectSeparator />
                {genreItems.slice(1).map((g) => (
                  <Fragment key={g.value}>
                    <SelectItem value={g.value}>
                      <span className="flex w-full items-baseline justify-between gap-4">
                        {g.label}
                        <span className="font-mono text-12 text-muted-foreground">{'count' in g ? g.count : ''}</span>
                      </span>
                    </SelectItem>
                    {/* The dub is no genre: set apart from them. */}
                    {g.value === GERMAN_DUB && <SelectSeparator />}
                  </Fragment>
                ))}
              </SelectContent>
            </Select>
          ) : (
            <NativeSelect aria-label={t.browse.genre} value={picked} onChange={(e) => pick(e.target.value)} wrapperClassName={GENRE_WIDTH}>
              {genreItems.map((g) => (
                <NativeSelectOption key={g.value} value={g.value}>
                  {g.label}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          )}

          <NativeSelect
            aria-label={t.browse.sort}
            value={sort}
            onChange={(e) => update('sort', e.target.value, 'added')}
            wrapperClassName="w-28 shrink-0 sm:hidden"
          >
            {SORTS.map((s) => (
              <NativeSelectOption key={s} value={s}>
                {t.browse.sorts[s]}
              </NativeSelectOption>
            ))}
          </NativeSelect>
          <ToggleGroup
            aria-label={t.browse.sort}
            value={[sort]}
            onValueChange={(v) => v[0] && update('sort', v[0], 'added')}
            className="ml-auto max-sm:hidden"
          >
            {SORTS.map((s) => (
              <ToggleGroupItem key={s} value={s}>
                {t.browse.sorts[s]}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </div>
      </header>

      {/* A later page that fails keeps the posters already there, with another try below them. */}
      {browseFailed ? (
        <LoadError error={browse.error} onRetry={() => browse.refetch()} retrying={browse.isFetching} />
      ) : genresFailed ? (
        // A genre waits for the genre map (above): without it, the titles would never be asked for.
        <LoadError error={genres.error} onRetry={() => genres.refetch()} retrying={genres.isFetching} />
      ) : browse.isPending || (genre && genres.isPending) ? (
        <PosterGridSkeleton />
      ) : items.length ? (
        <>
          <PosterGrid items={items} onEnd={browse.isFetchNextPageError ? undefined : loadMore} loadingMore={isFetchingNextPage} />
          {browse.isFetchNextPageError && (
            <div role="alert" className="mt-10 flex flex-wrap items-center justify-center gap-x-4 gap-y-2 text-sm text-muted-foreground">
              <p>{t.browse.loadMoreFailed}</p>
              <Button variant="secondary" size="sm" onClick={() => void fetchNextPage()} loading={isFetchingNextPage} loadingLabel={t.errors.retry}>
                {t.errors.retry}
              </Button>
            </div>
          )}
        </>
      ) : (
        <Empty className="py-24">
          <EmptyMedia variant="icon">
            <FilmIcon />
          </EmptyMedia>
          <EmptyTitle>{t.browse.emptyTitle}</EmptyTitle>
          <EmptyDescription>
            {dub ? t.browse.emptyDub : genre ? t.browse.emptyDescription(TYPE_NAMES[type]) : t.browse.emptyLibrary(TYPE_NAMES[type])}
          </EmptyDescription>
        </Empty>
      )}
    </main>
  )
}
