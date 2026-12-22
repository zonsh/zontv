import { useRouter } from 'expo-router'
import { useMemo } from 'react'
import { Billboard, BillboardWaiting } from '../../components/Billboard'
import { Failure } from '../../components/Failure'
import { Notice } from '../../components/Notice'
import type { RowLook, RowSpec } from '../../components/Row'
import { RowsPage } from '../../components/RowsPage'
import { useHome } from '../../lib/library'
import { genreRoute, watchRoute } from '../../lib/routes'
import { useLayout } from '../../lib/useLayout'
import { useWords } from '../../lib/words'

/** Each of core's rows in its look, by its key: posters, but for what's being watched, the Top 10s and what's new. */
const lookOf = (key: string): RowLook => (key === 'continue' ? 'continue' : key.startsWith('top:') ? 'ranked' : key.startsWith('new:') ? 'wide' : 'poster')

/** A genre with fewer titles left (what's being watched shows in its own row) looks forgotten rather than chosen. */
const GENRE_LEAST = 3

/** Home: a title large, what to go on with, and the rows under it. */
export default function Home() {
  const t = useWords()
  const router = useRouter()
  const layout = useLayout()
  const { featured, featuredPending, rows, error, refresh, retry, retrying } = useHome(t)
  const specs = useMemo<RowSpec[]>(
    () =>
      rows.filter((row) => !row.key.startsWith('genre:') || row.loading || (row.items?.length ?? 0) >= GENRE_LEAST).map((row) => ({
        ...row,
        look: lookOf(row.key),
        // Continue watching goes on at once; every other card opens its page.
        onPress: row.key === 'continue' ? (item) => router.push(watchRoute(item)) : undefined,
        onMore: row.key === 'mine' ? () => router.navigate('/list') : row.key.startsWith('genre:') ? () => router.push(genreRoute(row.key.slice(6))) : undefined,
      })),
    [rows, router],
  )
  if (error) return <Failure title={t.home.notLoaded} error={error} onRetry={() => void retry()} retrying={retrying} fill />
  return (
    <RowsPage
      rows={specs}
      refresh={refresh}
      empty={<Notice icon="film" title={t.home.empty} hint={t.home.emptyHint} top={featured?.length ? 24 : layout.top + 120} />}
      head={(scrollY) => (featured?.length ? <Billboard items={featured} scrollY={scrollY} /> : featuredPending ? <BillboardWaiting /> : null)}
    />
  )
}
