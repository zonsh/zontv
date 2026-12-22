import { BROWSE_SORTS, type BrowseSort } from '@zontv/core'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { useMemo, useState } from 'react'
import { ScrollView, View } from 'react-native'
import { Button, RoundButton } from '../../components/Button'
import { Failure } from '../../components/Failure'
import { Loading } from '../../components/Loading'
import { Notice } from '../../components/Notice'
import { PosterGrid } from '../../components/PosterGrid'
import { Txt } from '../../components/Txt'
import { useGenres, useLibraryPages } from '../../lib/library'
import { useLayout } from '../../lib/useLayout'
import { useWords } from '../../lib/words'

/** A genre, or the whole library (`all`), as posters in the order chosen, more coming in as it scrolls. */
export default function Genre() {
  const { name, kind: only } = useLocalSearchParams<{ name: string; kind?: 'movie' | 'series' }>()
  const router = useRouter()
  const t = useWords()
  const layout = useLayout()
  const kind = only === 'movie' || only === 'series' ? only : undefined
  const [sort, setSort] = useState<BrowseSort>('added')
  const genres = useGenres()
  const all = name === 'all'
  // The genre's names on the server: "Sci-Fi" and "Science Fiction" are one here.
  const variants = all ? undefined : (genres.data?.find((g) => g.name === name)?.variants ?? [name])
  const pages = useLibraryPages({ kind, genres: variants, sort }, all || !genres.isPending)
  const items = useMemo(() => pages.data?.pages.flatMap((p) => p.items) ?? [], [pages.data])
  const total = pages.data?.pages[0]?.total
  const title = all ? (kind ? t.browse.allOf(kind) : t.browse.all) : (t.genres[name] ?? name)
  return (
    <View style={{ flex: 1 }}>
      <PosterGrid
        items={items}
        onEnd={() => pages.hasNextPage && !pages.isFetchingNextPage && !pages.isFetchNextPageError && void pages.fetchNextPage()}
        empty={
          pages.isError ? (
            <Failure title={t.home.notLoaded} error={pages.error} onRetry={() => void pages.refetch()} retrying={pages.isFetching} />
          ) : pages.isPending ? (
            <Loading />
          ) : (
            <Notice icon="film" title={t.browse.empty} top={60} />
          )
        }
        foot={
          pages.isFetchingNextPage ? (
            <Loading />
          ) : pages.isFetchNextPageError ? (
            <View style={{ alignItems: 'center', gap: 12, paddingVertical: 20 }}>
              <Txt variant="small">{t.browse.moreFailed}</Txt>
              <Button small label={t.errors.retry} onPress={() => void pages.fetchNextPage()} />
            </View>
          ) : null
        }
        head={
          <View style={{ paddingTop: layout.insets.top + 66, paddingBottom: 12, gap: 14 }}>
            <View style={{ paddingLeft: layout.left, paddingRight: layout.right, gap: 2 }}>
              <Txt variant="display">{title}</Txt>
              <Txt variant="small" style={{ opacity: total === undefined ? 0 : 0.6 }}>
                {[!all && kind && (kind === 'movie' ? t.nav.movies : t.nav.shows), t.browse.titles(total ?? 0)].filter(Boolean).join(' · ')}
              </Txt>
            </View>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} accessibilityLabel={t.browse.sort} contentContainerStyle={{ paddingLeft: layout.left, paddingRight: layout.right, gap: 8 }}>
              {BROWSE_SORTS.map((s) => (
                <Button key={s} small kind={s === sort ? 'primary' : 'quiet'} label={t.browse.sorts[s]} state={{ selected: s === sort }} onPress={() => setSort(s)} />
              ))}
            </ScrollView>
          </View>
        }
      />
      <View pointerEvents="box-none" style={{ position: 'absolute', top: layout.insets.top + 8, left: layout.insets.left + 16 }}>
        <RoundButton icon="chevron-left" label={t.title.back} onPress={() => router.back()} />
      </View>
    </View>
  )
}
