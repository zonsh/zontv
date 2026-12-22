import type { BaseItemDto } from '@jellyfin/sdk/lib/generated-client/models'
import { Empty, EmptyDescription, EmptyMedia, EmptyTitle, Eyebrow, Heading, Item, ItemContent, ItemDescription, ItemTitle } from '@zonsh/ui'
import { SearchIcon } from 'licht-icons/react'
import { SEARCH_MIN_LENGTH } from '@zontv/core'
import { useLayoutEffect, useRef } from 'react'
import { Link, useSearchParams } from 'react-router'
import { LoadError } from '../components/ErrorBoundary'
import { EpisodeStill } from '../components/EpisodeStill'
import { PosterGrid, PosterGridSkeleton } from '../components/PosterGrid'
import { WatchedMark } from '../components/WatchedMark'
import { useT } from '../i18n'
import { episodeLabel } from '../lib/format'
import { useEpisodeSearch, useSearch } from '../lib/queries'
import { watchPath } from '../lib/routes'
import { onGridKeyDown, settle } from '../lib/rovingFocus'
import { PAGE_FOOT, PAGE_TOP } from '../lib/page'
import { useDocumentTitle } from '../lib/useDocumentTitle'

/**
 * Results for the header's search field, which keeps `q` in the URL: films and shows by name, those
 * the search is about without naming them (a studio, a keyword, their story), then episodes.
 */
export function Search() {
  const t = useT()
  const [params] = useSearchParams()
  const term = params.get('q')?.trim() ?? ''
  // Long enough to be searched for, by the same rule as the queries.
  const typed = term.length >= SEARCH_MIN_LENGTH
  const results = useSearch(term)
  const episodes = useEpisodeSearch(term)
  useDocumentTitle(term ? `${t.search.quoted(term)} · ${t.nav.search}` : t.nav.search)
  const titles = results.data
  const related = results.related
  // Episodes by name, once asked: a failed ask counts as none, so the page never waits on it, and
  // so does one paused offline (the phone's search has the same rule).
  const found = episodes.data ?? (episodes.isError || episodes.fetchStatus === 'paused' ? [] : undefined)
  // Counted once all three are in: episodes too, so a search that finds only episodes doesn't say 0.
  const total = titles && related && found ? titles.length + related.length + found.length : undefined
  const nothing = titles?.length === 0 && related?.length === 0 && found?.length === 0
  // Nothing to show yet, but the rest still on its way: a skeleton, not an empty space.
  const failed = results.isError && !titles
  const stillLooking = !!titles && !titles.length && !related?.length && !found?.length && (related === undefined || found === undefined)
  // What the search found, said to a screen reader as it settles: refining the term stays on this
  // page, so no heading is announced for it (App's useFocusOnNavigation leaves it to this). With
  // the term, so a refinement that finds as many is said too. A failure is LoadError's to say:
  // it's an alert itself.
  const status = !typed || failed ? '' : nothing ? t.search.nothing(term) : total != null ? t.search.foundFor(total, term) : ''

  return (
    <main className={`px-6 sm:px-10 lg:px-16 ${PAGE_TOP} ${PAGE_FOOT}`}>
      <p role="status" className="sr-only">
        {status}
      </p>
      {!typed ? (
        <Empty className="py-24">
          <EmptyMedia variant="icon">
            <SearchIcon />
          </EmptyMedia>
          {/* The page's heading until there's a term, where focus lands on arriving (App). */}
          <EmptyTitle render={<h1 />}>{t.search.startTitle}</EmptyTitle>
          <EmptyDescription>{t.search.startDescription}</EmptyDescription>
        </Empty>
      ) : (
        <>
          <header className="mb-10 flex items-baseline gap-3">
            <Heading level={2} as="h1">
              {t.search.quoted(term)}
            </Heading>
            {total != null && <span className="font-mono text-13 text-muted-foreground">{total}</span>}
          </header>
          {/* A refetch that fails keeps the results shown; only with none is there an error to say. */}
          {failed ? (
            <LoadError error={results.error} onRetry={() => results.refetch()} retrying={results.isFetching} />
          ) : !titles || stillLooking ? (
            <PosterGridSkeleton />
          ) : nothing ? (
            <Empty className="py-24">
              <EmptyMedia variant="icon">
                <SearchIcon />
              </EmptyMedia>
              <EmptyTitle>{t.search.nothing(term)}</EmptyTitle>
              <EmptyDescription>{t.search.nothingHint}</EmptyDescription>
            </Empty>
          ) : (
            titles.length > 0 && <PosterGrid items={titles} />
          )}
          {!!related?.length && !failed && (
            <section className={titles?.length ? 'mt-16' : undefined}>
              <Heading level={3} as="h2" className="mb-6">
                {t.search.related}
              </Heading>
              <PosterGrid items={related} />
            </section>
          )}
          {!!episodes.data?.length && <Episodes episodes={episodes.data} />}
        </>
      )}
    </main>
  )
}

/** Episodes found by their own name: each plays from here, with its show and code beside it. */
function Episodes({ episodes }: { episodes: BaseItemDto[] }) {
  const t = useT()
  const list = useRef<HTMLUListElement>(null)
  useLayoutEffect(() => settle(list.current), [episodes])
  return (
    <section className="mt-16">
      <Heading level={3} as="h2" className="mb-6">
        {t.title.episodes}
      </Heading>
      {/* One tab stop; the arrow keys move between the episodes (lib/rovingFocus). */}
      <ul ref={list} data-roving-grid onKeyDown={onGridKeyDown} className="grid gap-2 lg:grid-cols-2">
        {episodes.map((episode) => (
          <li key={episode.Id}>
            <Item render={<Link to={watchPath(episode)} tabIndex={-1} data-roving-item />} className="items-center gap-4">
              <EpisodeStill episode={episode} className="w-32 sm:w-40">
                {episode.UserData?.Played && <WatchedMark />}
              </EpisodeStill>
              <ItemContent className="min-w-0">
                <Eyebrow as="span" dir="auto">
                  {episode.SeriesName}
                </Eyebrow>
                <ItemTitle className="line-clamp-2">{episodeLabel(episode, t)}</ItemTitle>
                <ItemDescription className="line-clamp-2">{episode.Overview}</ItemDescription>
              </ItemContent>
            </Item>
          </li>
        ))}
      </ul>
    </section>
  )
}
