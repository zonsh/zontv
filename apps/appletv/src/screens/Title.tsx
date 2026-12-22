import type { BaseItemDto } from '@jellyfin/sdk/lib/generated-client/models'
import { useQueryClient } from '@tanstack/react-query'
import { idOf, seasonName, shownSeason } from '@zontv/core'
import { useCallback, useRef, useState } from 'react'
import { ScrollView, StyleSheet, TVFocusGuideView } from 'react-native'
import { Button, Loading } from '../components/Button'
import { Failure } from '../components/Notice'
import { PlayButtons } from '../components/PlayButton'
import { Screen } from '../components/Screen'
import { RowsPage, type PageHandle, type RowSpec } from '../components/RowsPage'
import type { Zone } from '../lib/back'
import type { Attach, Host } from '../lib/focus'
import { setFavourite, useEpisodes, useItem, useNextUp, useSeasons, useSimilar } from '../lib/library'
import { titleParams, useBack, useGo, watchParams, type ScreenProps } from '../lib/navigation'
import { useWords } from '../lib/words'
import { GUTTER } from '../theme'

/** A title: its art and story with Play, a show's episodes season by season, and what's like it. */
export function Title({ params }: ScreenProps<'Title'>) {
  const t = useWords()
  const { data: item, error, refetch } = useItem(params.id)
  return (
    <Screen>
      {item ? (
        <Page item={item} season={params.season} />
      ) : error ? (
        <Failure title={t.title.notLoaded} error={error} onRetry={() => void refetch()} />
      ) : (
        <Loading label={t.player.loading} />
      )}
    </Screen>
  )
}

function Page({ item, season }: { item: BaseItemDto; season?: string }) {
  const t = useWords()
  const go = useGo()
  const series = item.Type === 'Series' ? idOf(item) : undefined
  const seasons = useSeasons(series)
  const nextUp = useNextUp(series)
  const [chosen, setChosen] = useState(season)
  const active = shownSeason(seasons.data, chosen, { pending: nextUp.isPending, data: nextUp.data })
  const episodes = useEpisodes(series, active)
  const similar = useSimilar(idOf(item))
  const page = useRef<PageHandle>(null)
  const [zone, setZone] = useState<Zone>('top')
  // From the rows up to Play first, and from there back to where this page was opened.
  useBack(() => zone === 'rows' && !!page.current?.toTop())

  const open = useCallback((title: BaseItemDto) => go.navigate('Title', titleParams(title)), [go])
  const play = useCallback((episode: BaseItemDto) => go.navigate('Watch', watchParams(episode)), [go])
  const many = (seasons.data?.length ?? 0) > 1
  const rows: RowSpec[] = [
    ...(series
      ? [
          {
            key: 'episodes',
            title: many ? '' : seasons.data?.[0] ? seasonName(seasons.data[0], t) : t.title.episodes,
            items: episodes.data,
            loading: seasons.isPending || (!!active && episodes.isPending),
            shape: 'episode' as const,
            onPress: play,
            above: many && <Seasons seasons={seasons.data ?? []} active={active} onChoose={setChosen} />,
          },
        ]
      : []),
    { key: 'similar', title: t.title.similar, items: similar.data, loading: similar.isPending, quiet: true },
  ]
  return (
    <RowsPage
      ref={page}
      featured={item}
      actions={(first: Attach) => (
        <>
          <PlayButtons item={item} first={first} preferred />
          <MyListButton item={item} />
        </>
      )}
      rows={rows}
      onPressItem={open}
      onZone={setZone}
    />
  )
}

/** A show's seasons, one chosen; coming from the episodes the focus lands on that one. */
function Seasons({ seasons, active, onChoose }: { seasons: BaseItemDto[]; active: string | undefined; onChoose: (id: string) => void }) {
  const t = useWords()
  const [current, setCurrent] = useState<Host | null>(null)
  return (
    <TVFocusGuideView destinations={current ? [current] : undefined} accessibilityLabel={t.title.episodes}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.seasons}>
        {seasons.map((season) => (
          <Button key={idOf(season)} ref={season.Id === active ? setCurrent : undefined} quiet selected={season.Id === active} label={seasonName(season, t)} onPress={() => onChoose(idOf(season))} />
        ))}
      </ScrollView>
    </TVFocusGuideView>
  )
}

/** My list, its change shown at once and taken back if it doesn't save. */
function MyListButton({ item }: { item: BaseItemDto }) {
  const t = useWords()
  const client = useQueryClient()
  const [pressed, setPressed] = useState<boolean>()
  const saved = pressed ?? !!item.UserData?.IsFavorite
  const toggle = () => {
    setPressed(!saved)
    setFavourite(client, item, !saved).catch(() => setPressed(undefined))
  }
  return <Button icon={saved ? 'check' : 'plus'} label={t.nav.myList} selected={saved} onPress={toggle} />
}

const styles = StyleSheet.create({
  seasons: { paddingHorizontal: GUTTER, paddingVertical: 8, gap: 12 },
})
