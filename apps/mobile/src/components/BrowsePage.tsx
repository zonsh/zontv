import { genreCount, pickFeatured } from '@zontv/core'
import { useRouter } from 'expo-router'
import { useMemo } from 'react'
import { ScrollView, View } from 'react-native'
import { useBrowse } from '../lib/library'
import { genreRoute } from '../lib/routes'
import { useLayout } from '../lib/useLayout'
import { useWords } from '../lib/words'
import { Billboard, BillboardWaiting } from './Billboard'
import { Button } from './Button'
import { Failure } from './Failure'
import { Notice } from './Notice'
import type { RowSpec } from './Row'
import { RowsPage } from './RowsPage'
import { Txt } from './Txt'

/** Films or Shows: a new one large, with the page's name and its genres as capsules over it, and a row for the newest, the best rated and each larger genre. */
export function BrowsePage({ kind }: { kind: 'movie' | 'series' }) {
  const t = useWords()
  const router = useRouter()
  const layout = useLayout()
  const { genres, newest, newestPending, rows, error, refresh, retrying } = useBrowse(kind, t)
  const mine = useMemo(() => (genres ?? []).filter((g) => genreCount(g, kind)).sort((a, b) => genreCount(b, kind) - genreCount(a, kind)), [genres, kind])
  const specs = useMemo<RowSpec[]>(
    () =>
      rows.map((row) => ({
        ...row,
        look: row.key === 'added' ? 'wide' : 'poster',
        onMore: () => router.push(genreRoute(row.key.startsWith('genre:') ? row.key.slice(6) : 'all', kind)),
      })),
    [rows, router, kind],
  )
  const pick = pickFeatured(newest)
  const featured = useMemo(() => (pick?.BackdropImageTags?.length ? [pick] : undefined), [pick])
  if (error) return <Failure title={t.home.notLoaded} error={error} onRetry={() => void refresh()} retrying={retrying} fill />
  const head = (
    <View style={{ gap: 14 }}>
      <Txt variant="display" style={{ paddingLeft: layout.left, paddingRight: layout.right }}>
        {kind === 'movie' ? t.nav.movies : t.nav.shows}
      </Txt>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingLeft: layout.left, paddingRight: layout.right, gap: 8 }}>
        <Button small glass icon="grid" label={t.browse.allOf(kind)} onPress={() => router.push(genreRoute('all', kind))} />
        {mine.map((g) => (
          <Button key={g.name} small glass label={t.genres[g.name] ?? g.name} onPress={() => router.push(genreRoute(g.name, kind))} />
        ))}
      </ScrollView>
    </View>
  )
  return (
    <RowsPage
      rows={specs}
      refresh={refresh}
      empty={!newestPending && !newest?.length ? <Notice icon={kind === 'movie' ? 'film' : 'tv'} title={t.browse.empty} hint={t.home.emptyHint} top={80} /> : null}
      head={(scrollY) =>
        featured ? (
          <View>
            <Billboard items={featured} scrollY={scrollY} />
            <View pointerEvents="box-none" style={{ position: 'absolute', top: 0, left: 0, right: 0, paddingTop: layout.top + 8 }}>
              {head}
            </View>
          </View>
        ) : newestPending ? (
          <BillboardWaiting />
        ) : (
          <View style={{ paddingTop: layout.top + 8, paddingBottom: 26 }}>{head}</View>
        )
      }
    />
  )
}
