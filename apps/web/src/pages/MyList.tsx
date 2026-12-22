import { Empty, EmptyDescription, EmptyMedia, EmptyTitle, Heading } from '@zonsh/ui'
import { BookmarkIcon } from 'licht-icons/react'
import { LoadError } from '../components/ErrorBoundary'
import { PosterGrid, PosterGridSkeleton } from '../components/PosterGrid'
import { useT } from '../i18n'
import { useFavorites } from '../lib/queries'
import { PAGE_FOOT, PAGE_TOP } from '../lib/page'
import { useDocumentTitle } from '../lib/useDocumentTitle'

export function MyList() {
  const t = useT()
  const favorites = useFavorites()
  useDocumentTitle(t.myList.title)

  return (
    <main className={`px-6 sm:px-10 lg:px-16 ${PAGE_TOP} ${PAGE_FOOT}`}>
      <header className="mb-10 flex items-baseline gap-3">
        <Heading level={2} as="h1">
          {t.myList.title}
        </Heading>
        {favorites.data && <span className="font-mono text-13 text-muted-foreground">{favorites.data.length}</span>}
      </header>
      {/* A refetch that fails (after a change to the list, on a reconnect) keeps the list shown. */}
      {favorites.isError && !favorites.data ? (
        <LoadError error={favorites.error} onRetry={() => favorites.refetch()} retrying={favorites.isFetching} />
      ) : !favorites.data ? (
        <PosterGridSkeleton />
      ) : favorites.data.length ? (
        <PosterGrid items={favorites.data} />
      ) : (
        <Empty className="py-24">
          <EmptyMedia variant="icon">
            <BookmarkIcon />
          </EmptyMedia>
          <EmptyTitle>{t.myList.emptyTitle}</EmptyTitle>
          <EmptyDescription>{t.myList.emptyDescription}</EmptyDescription>
        </Empty>
      )}
    </main>
  )
}
