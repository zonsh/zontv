import type { BaseItemDto, BaseItemPerson } from '@jellyfin/sdk/lib/generated-client/models'
import { ImageType } from '@jellyfin/sdk/lib/generated-client/models'
import { haptic, Icon } from '@zonsh/ui-native'
import { displayTitle, episodeEntry, idOf, itemImageUrl, progressPercent, seasonName, shownSeason, timeLeft } from '@zontv/core'
import { Image } from 'expo-image'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { FlatList, Pressable, ScrollView, StyleSheet, useWindowDimensions, View, type ScrollViewInstance } from 'react-native'
import Animated, { useAnimatedScrollHandler, useAnimatedStyle, useSharedValue, type SharedValue } from 'react-native-reanimated'
import { Shade } from '../../components/Billboard'
import { Button, IconAction, RoundButton } from '../../components/Button'
import { ProgressBar } from '../../components/Card'
import { Facts } from '../../components/Facts'
import { Failure } from '../../components/Failure'
import { ListAction, WatchedAction } from '../../components/ListButton'
import { Loading } from '../../components/Loading'
import { Notice } from '../../components/Notice'
import { Art, Cover, TitleName } from '../../components/Picture'
import { Row } from '../../components/Row'
import { Solid } from '../../components/Solid'
import { Txt } from '../../components/Txt'
import { useEpisodes, useItem, useSeasons, useSimilar } from '../../lib/library'
import { genreRoute, titleRoute, watchRoute } from '../../lib/routes'
import { getApi } from '../../lib/session'
import { useGenreNames } from '../../lib/genreNames'
import { openMenu } from '../../lib/titleMenu'
import { heroHeight, useLayout, type Layout } from '../../lib/useLayout'
import { usePlayTarget } from '../../lib/usePlayTarget'
import { useWords } from '../../lib/words'
import { colors, fade, RADIUS } from '../../theme'

/** A title: its art and name, Play, the story, a show's episodes season by season, who's in it and what's like it. */
export default function Title() {
  // `season`: the season to open a show at (an episode's, from titleRoute).
  const { id, season } = useLocalSearchParams<{ id: string; season?: string }>()
  const router = useRouter()
  const t = useWords()
  const layout = useLayout()
  const { data: item, error, refetch, isFetching } = useItem(id)
  const scrollY = useSharedValue(0)
  // Only with no title at all: a refetch in the background that fails keeps the page it showed.
  return (
    <View style={{ flex: 1 }}>
      {item ? <Page item={item} season={season} scrollY={scrollY} /> : error ? <Failure title={t.title.notLoaded} error={error} onRetry={() => void refetch()} retrying={isFetching} fill /> : <Loading fill />}
      <TopBar title={item ? displayTitle(item) : ''} scrollY={scrollY} from={heroHeight(layout) * 0.72} onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
    </View>
  )
}

/** Back, floating over the art; once that has gone by, the title's name comes in beside it, on black. */
function TopBar({ title, scrollY, from, onBack }: { title: string; scrollY: SharedValue<number>; from: number; onBack: () => void }) {
  const t = useWords()
  const { insets } = useLayout()
  const gone = useAnimatedStyle(() => ({ opacity: Math.min(1, Math.max(0, (scrollY.get() - from) / 60)) }))
  return (
    <View pointerEvents="box-none" style={[styles.bar, { height: insets.top + 60, paddingTop: insets.top + 8, paddingLeft: insets.left + 16, paddingRight: insets.right + 16 }]}>
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { bottom: -28, backgroundImage: fade('to top', 0, 34) }, gone]} />
      <RoundButton icon="chevron-left" label={t.title.back} onPress={onBack} />
      <Animated.View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[{ flex: 1 }, gone]}>
        <Txt variant="title" numberOfLines={1} maxFontSizeMultiplier={1.3} style={{ textAlign: 'center' }}>
          {title}
        </Txt>
      </Animated.View>
      <View style={{ width: 44 }} />
    </View>
  )
}

function Page({ item, season, scrollY }: { item: BaseItemDto; season?: string; scrollY: SharedValue<number> }) {
  const t = useWords()
  const router = useRouter()
  const layout = useLayout()
  const series = item.Type === 'Series' ? idOf(item) : undefined
  const play = usePlayTarget(item, t)
  const seasons = useSeasons(series)
  const [chosen, setChosen] = useState(season)
  // Where the show is being watched, core's rule as on the web: a lone season at once, else next up's.
  const active = shownSeason(seasons.data, chosen, play.nextUp)
  const episodes = useEpisodes(series, active)
  const similar = useSimilar(idOf(item))
  const onScroll = useAnimatedScrollHandler((e) => {
    scrollY.set(e.contentOffset.y)
  })
  const open = useCallback((title: BaseItemDto) => router.push(titleRoute(title)), [router])
  const start = useCallback((episode: BaseItemDto) => router.push(watchRoute(episode)), [router])
  // Beside one another where there's the width for it, under one another on a phone.
  const across = layout.tablet || layout.short
  const failed = (seasons.isError && !seasons.data) || (episodes.isError && !episodes.data)
  const waiting = !!series && !failed && (seasons.isPending || !active || episodes.isPending) && seasons.data?.length !== 0
  const none = !!series && (seasons.data?.length === 0 || (!!active && episodes.data?.length === 0))
  const renderEpisode = useCallback(({ item: episode }: { item: BaseItemDto }) => <EpisodeRow episode={episode} onPlay={start} layout={layout} />, [start, layout])

  const head = (
    <>
      <Hero item={item} scrollY={scrollY} layout={layout} play={play} />
      {series && (
        <View style={{ gap: 18, paddingTop: 30, paddingBottom: 18 }}>
          <Seasons seasons={seasons.data ?? []} active={active} onChoose={setChosen} layout={layout} />
          {failed && (
            <Failure
              title={t.title.notLoaded}
              error={seasons.isError ? seasons.error : episodes.error}
              onRetry={() => void (seasons.isError ? seasons.refetch() : episodes.refetch())}
              retrying={seasons.isFetching || episodes.isFetching}
            />
          )}
          {waiting && <Loading />}
          {none && <Notice icon="tv" title={t.title.noEpisodes} top={12} />}
          {across && !!episodes.data?.length && <EpisodeShelf key={active} episodes={episodes.data} next={play.target} onPlay={start} layout={layout} />}
        </View>
      )}
    </>
  )
  return (
    <Animated.FlatList
      data={series && !across ? (episodes.data ?? []) : []}
      keyExtractor={idOf}
      renderItem={renderEpisode}
      ListHeaderComponent={head}
      ListFooterComponent={
        <View style={{ gap: 34, paddingTop: 34 }}>
          <Cast people={item.People ?? []} layout={layout} />
          <Row row={{ key: 'similar', title: t.title.similar, items: similar.data, loading: similar.isPending }} onPress={open} />
        </View>
      }
      onScroll={onScroll}
      scrollEventThrottle={16}
      showsVerticalScrollIndicator={false}
      initialNumToRender={6}
      windowSize={7}
      contentContainerStyle={{ paddingBottom: layout.insets.bottom + 40 }}
    />
  )
}

/** The art with the name on it, Play, what can be done with the title, and its story. */
function Hero({ item, scrollY, layout, play }: { item: BaseItemDto; scrollY: SharedValue<number>; layout: Layout; play: ReturnType<typeof usePlayTarget> }) {
  const t = useWords()
  const router = useRouter()
  const side = layout.wide || layout.short
  // Shorter than Home's on a phone: the story and the first episodes come into the first screen.
  const height = side ? heroHeight(layout) : Math.min(layout.height * 0.52, layout.width * 1.12)
  // Pulled down, the picture grows with the finger; scrolled, it stays behind.
  const behind = useAnimatedStyle(() => {
    const y = scrollY.get()
    return { transform: y < 0 ? [{ translateY: y / 2 }, { scale: 1 - y / height }] : [{ translateY: y * 0.35 }] }
  })
  const { target, label, waiting, failed, retry } = play
  const left = target ? timeLeft(target, t) : undefined
  const percent = target ? progressPercent(target) : undefined
  const genres = useGenreNames(item)
  const watch = (from?: number) => (target ? router.push(watchRoute(target, from === undefined ? {} : { start: from })) : failed && retry())
  const logo = layout.wide ? { width: 420, height: 160 } : layout.tablet ? { width: 340, height: 130 } : { width: Math.min(270, layout.room * 0.76), height: layout.short ? 76 : 100 }
  const actions = (
    <View style={[styles.actions, !side && { justifyContent: 'center' }]}>
      <ListAction item={item} />
      <WatchedAction item={item} />
      {percent !== undefined && <IconAction icon="skip-back" label={t.title.startOver} onPress={() => watch(0)} />}
    </View>
  )
  const words = (
    <View style={{ gap: 14, alignItems: side ? 'flex-start' : 'center' }}>
      <TitleName item={item} {...logo} align={side ? 'left' : 'center'} />
      <Facts item={item} center={!side} />
    </View>
  )
  const main = (
    <View style={{ gap: 16 }}>
      {percent !== undefined && (
        <View style={styles.progress}>
          <View style={styles.progressTrack}>
            <View style={[styles.progressBar, { width: `${percent}%` }]} />
          </View>
          <Txt variant="small" color={colors.soft}>
            {left ?? ''}
          </Txt>
        </View>
      )}
      <View style={side && styles.sideBySide}>
        <Button kind="primary" icon={failed ? 'refresh-ccw' : 'play'} label={label} loading={waiting} disabled={!waiting && !target && !failed} onPress={() => watch()} style={side ? { minWidth: 200 } : undefined} />
        {side && actions}
      </View>
      {!!item.Overview && <Overview text={item.Overview} />}
      {!side && actions}
      {!!genres.length && (
        <View style={[styles.genres, !side && { justifyContent: 'center' }]}>
          {genres.map((g) => (
            <Button key={g.name} small label={g.label} onPress={() => router.push(genreRoute(g.name))} />
          ))}
        </View>
      )}
    </View>
  )
  const edges = { paddingLeft: layout.left, paddingRight: layout.right }
  if (side)
    return (
      <View style={{ minHeight: height, justifyContent: 'flex-end', overflow: 'hidden' }}>
        <Animated.View style={[StyleSheet.absoluteFill, behind]}>
          <Art item={item} width={layout.width} />
        </Animated.View>
        <Shade side />
        <View style={[edges, { paddingTop: layout.insets.top + 70, gap: 20, maxWidth: 640 + layout.left }]}>
          {words}
          {main}
        </View>
      </View>
    )
  return (
    <View>
      <View style={{ height, justifyContent: 'flex-end' }}>
        <Animated.View style={[StyleSheet.absoluteFill, behind]}>
          <Art item={item} width={height * 1.6} />
          <Shade side={false} />
        </Animated.View>
        <View style={edges}>{words}</View>
      </View>
      <View style={[edges, { paddingTop: 20 }, layout.tablet && { width: '100%', maxWidth: 620, alignSelf: 'center' }]}>{main}</View>
    </View>
  )
}

const OVERVIEW_LINES = 4

/** The story, cut at a few lines; a tap opens the rest. */
function Overview({ text }: { text: string }) {
  const t = useWords()
  const [expanded, setExpanded] = useState(false)
  const [long, setLong] = useState(false)
  return (
    <Pressable
      disabled={!long}
      accessibilityRole={long ? 'button' : undefined}
      accessibilityLabel={text}
      accessibilityState={long ? { expanded } : undefined}
      accessibilityHint={long ? (expanded ? t.title.showLess : t.title.showMore) : undefined}
      onPress={() => setExpanded((x) => !x)}
    >
      <Txt color={colors.soft} numberOfLines={expanded ? undefined : OVERVIEW_LINES}>
        {text}
      </Txt>
      {/* An uncut copy, unseen, counts the lines: a cut text reports only the ones it shows. */}
      <Txt aria-hidden pointerEvents="none" style={styles.uncut} onTextLayout={(e) => setLong(e.nativeEvent.lines.length > OVERVIEW_LINES)}>
        {text}
      </Txt>
      {long && (
        <Txt variant="label" style={{ marginTop: 6, fontSize: 15 }}>
          {expanded ? t.title.showLess : t.title.showMore}
        </Txt>
      )}
    </Pressable>
  )
}

/** A show's seasons as capsules, the one open in view; with a single one, its name. */
function Seasons({ seasons, active, onChoose, layout }: { seasons: BaseItemDto[]; active: string | undefined; onChoose: (id: string) => void; layout: Layout }) {
  const t = useWords()
  const scroller = useRef<ScrollViewInstance>(null)
  const at = useRef(new Map<string, number>())
  useEffect(() => {
    const x = active ? at.current.get(active) : undefined
    if (x !== undefined) scroller.current?.scrollTo({ x: Math.max(0, x - layout.left), animated: true })
  }, [active, layout.left])
  if (seasons.length < 2)
    return (
      <Txt variant="row" style={{ paddingLeft: layout.left, paddingRight: layout.right }}>
        {seasons[0] ? seasonName(seasons[0], t) : t.title.episodes}
      </Txt>
    )
  return (
    <ScrollView ref={scroller} horizontal showsHorizontalScrollIndicator={false} accessibilityLabel={t.title.season} contentContainerStyle={{ paddingLeft: layout.left, paddingRight: layout.right, gap: 8 }}>
      {seasons.map((season) => {
        const id = idOf(season)
        return (
          <View key={id} onLayout={(e) => at.current.set(id, e.nativeEvent.layout.x)}>
            <Button
              small
              kind={id === active ? 'primary' : 'quiet'}
              label={seasonName(season, t)}
              state={{ selected: id === active }}
              onPress={() => {
                if (id !== active) haptic.selection()
                onChoose(id)
              }}
            />
          </View>
        )
      })}
    </ScrollView>
  )
}

/** An episode's still, with how far into it and whether it's been seen. */
function Still({ episode, width }: { episode: BaseItemDto; width: number }) {
  const progress = episode.UserData?.Played ? undefined : progressPercent(episode)
  return (
    <View style={[styles.still, { width, height: (width * 9) / 16 }]}>
      <Cover item={episode} shape="landscape" width={width} />
      <View style={styles.stillPlay}>{episode.UserData?.Played ? <Icon name="check" size={16} color={colors.foreground} /> : <Solid name="play" size={15} />}</View>
      {progress !== undefined && <ProgressBar percent={progress} />}
    </View>
  )
}

/** What a screen reader hears of an episode, and what a tap and a hold do. */
function useEpisodeProps(episode: BaseItemDto, onPlay: (episode: BaseItemDto) => void) {
  const t = useWords()
  const entry = useMemo(() => episodeEntry(episode, t), [episode, t])
  const name = `${entry.number != null ? `${entry.number}. ` : ''}${entry.title}`
  return {
    entry,
    name,
    press: {
      accessibilityRole: 'button' as const,
      accessibilityLabel: [name, entry.duration, entry.played ? t.title.watched : entry.progress > 0 && t.title.percentWatched(Math.round(entry.progress * 100))].filter(Boolean).join(', '),
      accessibilityActions: [{ name: 'menu', label: t.title.more }],
      onAccessibilityAction: () => openMenu(episode),
      onPress: () => onPlay(episode),
      onLongPress: () => openMenu(episode),
    },
  }
}

/** On a phone: the still at the left with the name beside it, what happens under both. */
const EpisodeRow = memo(function EpisodeRow({ episode, onPlay, layout }: { episode: BaseItemDto; onPlay: (episode: BaseItemDto) => void; layout: Layout }) {
  const { entry, name, press } = useEpisodeProps(episode, onPlay)
  const { fontScale } = useWindowDimensions()
  return (
    <Pressable {...press} style={({ pressed }) => [{ paddingLeft: layout.left, paddingRight: layout.right, paddingVertical: 11, gap: 9 }, pressed && { backgroundColor: colors.sheet }]}>
      <View style={{ flexDirection: fontScale > 1.5 ? 'column' : 'row', gap: 14, alignItems: fontScale > 1.5 ? 'flex-start' : 'center' }}>
        <Still episode={episode} width={Math.min(140, layout.room * 0.37)} />
        <View style={{ flex: 1, gap: 3 }}>
          <Txt variant="title" numberOfLines={3}>
            {name}
          </Txt>
          {!!entry.duration && (
            <Txt variant="small" color={colors.muted}>
              {entry.duration}
            </Txt>
          )}
        </View>
      </View>
      {!!entry.description && (
        <Txt variant="small" color={colors.muted} numberOfLines={3}>
          {entry.description}
        </Txt>
      )}
    </Pressable>
  )
})

const EPISODE = 280

/** On a wide window: the season's episodes side by side, opening at the one to go on with. */
function EpisodeShelf({ episodes, next, onPlay, layout }: { episodes: BaseItemDto[]; next: BaseItemDto | undefined; onPlay: (episode: BaseItemDto) => void; layout: Layout }) {
  const step = EPISODE + 16
  const at = Math.max(0, episodes.findIndex((e) => e.Id === next?.Id))
  return (
    <FlatList
      horizontal
      data={episodes}
      keyExtractor={idOf}
      renderItem={({ item }) => <EpisodeCard episode={item} onPlay={onPlay} />}
      getItemLayout={(_, index) => ({ length: step, offset: step * index, index })}
      initialScrollIndex={at}
      showsHorizontalScrollIndicator={false}
      snapToInterval={step}
      decelerationRate="fast"
      contentContainerStyle={{ paddingLeft: layout.left, paddingRight: layout.right, gap: 16 }}
    />
  )
}

const EpisodeCard = memo(function EpisodeCard({ episode, onPlay }: { episode: BaseItemDto; onPlay: (episode: BaseItemDto) => void }) {
  const { entry, name, press } = useEpisodeProps(episode, onPlay)
  return (
    <Pressable {...press} style={({ pressed }) => [{ width: EPISODE, gap: 10 }, pressed && { opacity: 0.7 }]}>
      <Still episode={episode} width={EPISODE} />
      <View style={{ gap: 3 }}>
        <Txt variant="title" numberOfLines={1}>
          {name}
        </Txt>
        <Txt variant="small" color={colors.muted} numberOfLines={3}>
          {[entry.duration, entry.description].filter(Boolean).join(' · ')}
        </Txt>
      </View>
    </Pressable>
  )
})

/** The faces of a title: its leads, then who directed it. */
function Cast({ people, layout }: { people: BaseItemPerson[]; layout: Layout }) {
  const t = useWords()
  const shown = useMemo(() => {
    const leads = people.filter((p) => p.Type === 'Actor' || p.Type === 'GuestStar').slice(0, 14)
    return [...leads, ...people.filter((p) => p.Type === 'Director').slice(0, 2)]
  }, [people])
  if (!shown.length) return null
  return (
    <View style={{ gap: 14 }}>
      <Txt variant="row" style={{ paddingLeft: layout.left }}>
        {t.title.cast}
      </Txt>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingLeft: layout.left, paddingRight: layout.right, gap: 14 }}>
        {shown.map((person, i) => (
          <View key={`${person.Id}${i}`} accessible accessibilityLabel={[person.Name, person.Role].filter(Boolean).join(', ')} style={styles.person}>
            <View style={styles.face}>
              <Icon name="user" size={26} color={colors.muted} />
              {!!person.PrimaryImageTag && (
                <Image source={itemImageUrl(getApi(), person.Id ?? '', ImageType.Primary, { maxWidth: 240, tag: person.PrimaryImageTag, quality: 85 })} contentFit="cover" contentPosition="top" transition={200} style={StyleSheet.absoluteFill} />
              )}
            </View>
            <Txt variant="small" numberOfLines={2} style={{ textAlign: 'center' }}>
              {person.Name}
            </Txt>
            {!!person.Role && (
              <Txt variant="small" color={colors.muted} numberOfLines={1} style={{ textAlign: 'center', marginTop: -4 }}>
                {person.Role}
              </Txt>
            )}
          </View>
        ))}
      </ScrollView>
    </View>
  )
}

const styles = StyleSheet.create({
  bar: { position: 'absolute', top: 0, left: 0, right: 0, flexDirection: 'row', alignItems: 'center', gap: 12 },
  actions: { flexDirection: 'row', gap: 20 },
  sideBySide: { flexDirection: 'row', alignItems: 'center', gap: 20 },
  genres: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  progress: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  progressTrack: { flex: 1, height: 4, borderRadius: 2, overflow: 'hidden', backgroundColor: colors.glassPressed },
  progressBar: { height: 4, backgroundColor: colors.foreground },
  uncut: { position: 'absolute', left: 0, right: 0, opacity: 0 },
  still: { borderRadius: RADIUS - 2, borderCurve: 'continuous', overflow: 'hidden', backgroundColor: colors.card },
  stillPlay: { position: 'absolute', left: 8, bottom: 10, width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center', paddingLeft: 1, backgroundColor: 'rgba(0,0,0,0.6)' },
  person: { width: 88, alignItems: 'center', gap: 8 },
  face: { width: 76, height: 76, borderRadius: 38, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', backgroundColor: colors.card },
})
