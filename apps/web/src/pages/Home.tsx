import type { BaseItemDto } from '@jellyfin/sdk/lib/generated-client/models'
import { useQueryClient, type UseQueryResult } from '@tanstack/react-query'
import { Button, Empty, EmptyActions, EmptyDescription, EmptyMedia, EmptyTitle } from '@zonsh/ui'
import { FilmIcon } from 'licht-icons/react'
import { Link } from 'react-router'
import { LoadError } from '../components/ErrorBoundary'
import { Hero } from '../components/Hero'
import { Row } from '../components/Row'
import { useT } from '../i18n'
import { genreName } from '../lib/format'
import { languageName, libraryKind } from '../lib/libraryTitle'
import { PAGE_FOOT, PAGE_TOP } from '../lib/page'
import { browsePath } from '../lib/routes'
import { useHomeData, type RowState } from '../lib/useHomeData'

export function Home() {
  const t = useT()
  const { featured, watching, favorites, libraries, mine, rows, newest, latest, down, empty, continuing, because, top, discoverRows, forYou } = useHomeData()
  const qc = useQueryClient()
  return (
    <main className={PAGE_FOOT}>
      <h1 className="sr-only">{t.nav.home}</h1>
      {down ? (
        <LoadError error={watching.error ?? libraries.error} onRetry={() => qc.refetchQueries({ type: 'active' })} retrying={watching.isFetching || libraries.isFetching} className={PAGE_TOP} />
      ) : empty ? (
        <Empty className={PAGE_TOP}>
          <EmptyMedia variant="icon">
            <FilmIcon />
          </EmptyMedia>
          <EmptyTitle>{t.rows.emptyTitle}</EmptyTitle>
          <EmptyDescription>{t.rows.emptyDescription}</EmptyDescription>
          <EmptyActions>
            <Button variant="secondary" nativeButton={false} render={<Link to={browsePath()} />}>
              {t.rows.browse}
            </Button>
          </EmptyActions>
        </Empty>
      ) : (
        <>
          <Hero items={featured.isError && !featured.data ? [] : featured.data} />
          <div className="relative z-10 -mt-24 space-y-8 sm:space-y-12">
            <Row title={t.rows.continueWatching} items={watching.data} loading={watching.isPending} peek {...failure(watching)} />
            <Row title={t.rows.myList} items={mine} loading={favorites.isPending || !continuing} href="/list" {...failure(favorites)} />
            {forYou && <Row title={t.rows.forYou} items={forYou.items} loading={forYou.loading} />}
            {because[0] && <Row title={t.rows.because(because[0].title.name)} items={because[0].items} loading={because[0].loading} />}
            <Row title={t.rows.top('movie')} items={top[0]?.data} loading={top[0]?.isPending} ranked />
            {discoverRows.fresh && <Row title={t.rows.fresh} items={discoverRows.fresh.items} loading={discoverRows.fresh.loading} />}
            {rows.slice(0, 2).map(({ genre, items, loading, query }) => (
              <Row
                key={genre.name}
                title={genreName(genre.name, t)}
                items={items}
                loading={loading}
                href={browsePath({ genre: genre.name })}
                {...(query && failure(query))}
              />
            ))}
            {discoverRows.themes[0] && <Row title={t.rows.theme(discoverRows.themes[0].key)} items={discoverRows.themes[0].items} loading={discoverRows.themes[0].loading} />}
            {because[1] && <Row title={t.rows.because(because[1].title.name)} items={because[1].items} loading={because[1].loading} />}
            <Row title={t.rows.top('series')} items={top[1]?.data} loading={top[1]?.isPending} ranked />
            {discoverRows.franchise && <Row title={discoverRows.franchise.name} items={discoverRows.franchise.items} loading={discoverRows.franchise.loading} />}
            {discoverRows.themes[1] && <Row title={t.rows.theme(discoverRows.themes[1].key)} items={discoverRows.themes[1].items} loading={discoverRows.themes[1].loading} />}
            {rows.slice(2).map(({ genre, items, loading, query }) => (
              <Row
                key={genre.name}
                title={genreName(genre.name, t)}
                items={items}
                loading={loading}
                href={browsePath({ genre: genre.name })}
                {...(query && failure(query))}
              />
            ))}
            {libraries.data?.map((lib, i) => (
              <LatestRow key={lib.Id} library={lib} items={newest[i]} query={latest[i]} loading={!continuing} />
            ))}
          </div>
        </>
      )}
    </main>
  )
}

/** A row's failure and its retry, for Row. */
const failure = (query: Pick<UseQueryResult<unknown>, 'isError' | 'error' | 'refetch' | 'isFetching'>) =>
  query.isError ? { error: query.error, onRetry: () => void query.refetch(), retrying: query.isFetching } : {}

function LatestRow({
  library,
  items,
  query,
  loading,
}: {
  library: BaseItemDto
  items: BaseItemDto[] | undefined
  query: RowState<BaseItemDto[]> | undefined
  loading: boolean
}) {
  const t = useT()
  // "New films in English" rather than the admin's "Neu in Filme English".
  const kind = libraryKind(library)
  const title = kind ? t.rows.newOf(kind.kind, kind.language && languageName(kind.language, t.locale)) : t.rows.newIn(library.Name ?? '')
  return <Row title={title} items={items} loading={!query || query.isPending || loading} fresh {...(query && failure(query))} />
}
