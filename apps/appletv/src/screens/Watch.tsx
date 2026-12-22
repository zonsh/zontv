import type { BaseItemDto } from '@jellyfin/sdk/lib/generated-client/models'
import { clock, describeProblem, displayTitle, episodeLabel, nextUnattended, startedByItself, TICKS_PER_MS, type Segment } from '@zontv/core'
import { Image } from 'expo-image'
import { LinearGradient } from 'expo-linear-gradient'
import { VideoView } from 'expo-video'
import { useCallback, useEffect, useRef, useState } from 'react'
import { ActivityIndicator, Pressable, StyleSheet, TVEventControl, TVFocusGuideView, useTVEventHandler, View } from 'react-native'
import Animated, { FadeIn, FadeInRight, FadeOut, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated'
import { Button, Loading } from '../components/Button'
import { Icon } from '../components/Icon'
import { ListRow } from '../components/ListRow'
import { Txt } from '../components/Txt'
import { playerBack } from '../lib/back'
import { sendFocus, type Host } from '../lib/focus'
import { artwork, useEpisodeAfter, useItem, useMe, usePrefs, useSegments } from '../lib/library'
import { useBack, useGo, watchParams, type ScreenProps } from '../lib/navigation'
import { hold, HOLD_TICK_MS, press, SETTLE_MS, slide, upNextDue } from '../lib/seek'
import { usePlayback, type Failure } from '../lib/usePlayback'
import { useWords } from '../lib/words'
import { colors, EDGE, GUTTER, QUICK, RADIUS } from '../theme'

/** The player: AVPlayer's picture, and the app's own controls over it, so tracks chosen here are the server's, and remembered. */
export function Watch({ params: { id, start } }: ScreenProps<'Watch'>) {
  const { goBack } = useGo()
  const { data: item, error, refetch } = useItem(id)
  const playback = usePlayback(item, { startMs: start })
  const t = playback.words
  if (error && !item) return <Failed failure={{ message: describeProblem(error, t, { other: t.title.notLoaded }), offerConverted: false }} onRetry={() => void refetch()} />
  if (playback.status === 'failed' && playback.failure) return <Failed failure={playback.failure} onRetry={playback.retry} />
  return <Playing id={id} playback={playback} onClose={goBack} />
}

/** Why it stopped, and what can be done. */
function Failed({ failure, onRetry }: { failure: Failure; onRetry: (converted?: boolean) => void }) {
  const t = useWords()
  return (
    <View style={[styles.black, styles.failed]}>
      <Txt variant="title" style={{ textAlign: 'center', maxWidth: 900 }}>
        {failure.message}
      </Txt>
      <View style={{ flexDirection: 'row', gap: 20 }}>
        {failure.offerConverted && <Button label={t.player.tryConverted} onPress={() => onRetry(true)} preferred />}
        <Button label={t.errors.retry} icon="refresh-ccw" onPress={() => onRetry()} preferred={!failure.offerConverted} />
      </View>
    </View>
  )
}

/** How long the controls stay without a press while it plays. */
const IDLE_MS = 5000
/** The next episode's countdown. */
const COUNTDOWN_S = 10

/**
 * Who's still there, across the players that follow one another: how many episodes started by
 * themselves, when the remote was last used, and which one the countdown just started.
 */
const unattended = { count: 0, lastTouch: 0, autoStarted: undefined as string | undefined }

function Playing({ id, playback, onClose }: { id: string; playback: ReturnType<typeof usePlayback>; onClose: () => void }) {
  const { player, prepared, status, buffering, playing, time, seek, words: t } = playback
  const go = useGo()
  const item = prepared?.item
  const length = Math.floor((item?.RunTimeTicks ?? 0) / TICKS_PER_MS) || player.duration * 1000
  const segments = useSegments(item?.Id ?? undefined).data
  const prefs = usePrefs().data
  const next = useEpisodeAfter(item).data ?? undefined
  const autoplay = useMe().data?.Configuration?.EnableNextEpisodeAutoPlay !== false

  const [controls, setControls] = useState(false)
  const [menu, setMenu] = useState(false)
  const [onTimeline, setOnTimeline] = useState(false)
  // Where a seek is heading that hasn't been made yet; the timeline shows it at once.
  const [heading, setHeading] = useState<number>()
  const [dismissed, setDismissed] = useState(false)
  const stage = useRef<Host>(null)

  const credits = segments?.find((s) => s.kind === 'credits')?.startMs
  const card = !!next && !dismissed && !menu && status !== 'preparing' && status !== 'opening' && (status === 'ended' || upNextDue(time, length, credits))
  const skip = !card && !menu ? segments?.find((s) => (s.kind !== 'credits' || !next) && time >= s.startMs && time < s.endMs - 1000) : undefined
  // After a few episodes nobody touched the remote for, the next one asks first (core's rule).
  const [waits] = useState(() => {
    if (unattended.autoStarted !== id) unattended.count = 0
    return nextUnattended(unattended.count, { byItself: true }).ask
  })
  useEffect(
    () => () => {
      if (unattended.autoStarted === id) unattended.autoStarted = undefined
    },
    [id],
  )

  // The controls rest after a while of playing; every press starts the while again.
  const [touch, setTouch] = useState(0)
  useEffect(() => {
    if (!controls || menu || !playing || heading !== undefined) return
    const timer = setTimeout(() => setControls(false), IDLE_MS)
    return () => clearTimeout(timer)
  }, [controls, menu, playing, heading, touch])

  // What was asked for, not whether it moves: a seek stops it for a moment, and isn't a pause.
  const [paused, setPaused] = useState(false)
  const toggle = useCallback(() => {
    if (paused) player.play()
    else player.pause()
    setPaused(!paused)
    setControls(true)
  }, [paused, player])

  // One seek once the presses rest (seek.ts).
  const settle = useRef<ReturnType<typeof setTimeout>>(undefined)
  const holding = useRef<ReturnType<typeof setInterval>>(undefined)
  const sliding = useRef<number>(undefined)
  const target = useRef<number>(undefined)
  const head = (to: number) => {
    target.current = to
    setHeading(to)
    setControls(true)
    clearTimeout(settle.current)
  }
  const commit = (after = 0) => {
    clearTimeout(settle.current)
    settle.current = setTimeout(() => {
      if (target.current !== undefined) seek(target.current)
      target.current = undefined
      setHeading(undefined)
    }, after)
  }
  useEffect(
    () => () => {
      clearTimeout(settle.current)
      clearInterval(holding.current)
    },
    [],
  )
  const seeks = !menu && !card && (onTimeline || !controls) && !!prepared

  // A finger along the remote moves the film while the timeline has the focus.
  useEffect(() => {
    if (!onTimeline) return
    TVEventControl.enableTVPanGesture()
    return () => TVEventControl.disableTVPanGesture()
  }, [onTimeline])

  useTVEventHandler((event) => {
    if (event.eventType === 'pan' && !onTimeline) return
    unattended.lastTouch = Date.now()
    unattended.count = 0
    setTouch((n) => n + 1)
    const { eventType, eventKeyAction, body } = event
    if (eventType === 'playPause') return toggle()
    if (eventType === 'left' || eventType === 'right') {
      if (!seeks) return
      head(press(target.current ?? time, eventType === 'right' ? 1 : -1, length))
      return commit(SETTLE_MS)
    }
    if (eventType === 'longLeft' || eventType === 'longRight') {
      clearInterval(holding.current)
      if (eventKeyAction !== 0) return target.current === undefined ? undefined : commit()
      if (!seeks) return
      const began = Date.now()
      const direction = eventType === 'longRight' ? 1 : -1
      holding.current = setInterval(() => head(hold(target.current ?? time, direction, Date.now() - began, length)), HOLD_TICK_MS)
      return
    }
    if (eventType === 'pan' && body && seeks) {
      if (body.state === 'Began') sliding.current = target.current ?? time
      const to = slide(sliding.current ?? time, body.x ?? 0, body.y ?? 0, length)
      if (body.state === 'Ended') {
        if (target.current !== undefined) commit()
        sliding.current = undefined
      } else if (to !== undefined) head(to)
      return
    }
    // Up, Down or a swipe with nothing on screen: the controls, which take the focus.
    if (/^(up|down|swipe)/i.test(eventType) && !controls && !card) setControls(true)
  })

  // Skipped by itself where the profile asks for it; once each, so jumping back into one stays.
  const skipped = useRef(new Set<number>())
  useEffect(() => {
    if (!prefs?.skipIntros || skip?.kind !== 'intro' || skipped.current.has(skip.startMs)) return
    skipped.current.add(skip.startMs)
    seek(skip.endMs)
  }, [prefs?.skipIntros, skip, seek])

  const playNext = useCallback(
    (byItself: boolean) => {
      if (!next) return
      const self = byItself && startedByItself(Date.now(), unattended.lastTouch)
      unattended.count = nextUnattended(unattended.count, { byItself: self }).count
      unattended.autoStarted = self ? (next.Id ?? undefined) : undefined
      go.replace('Watch', watchParams(next))
    },
    [next, go],
  )
  // At the end: closed, unless the next one's card is there to be answered.
  useEffect(() => {
    if (status === 'ended' && !card) onClose()
  }, [status, card, onClose])

  useBack(() => {
    const step = playerBack({ panel: menu || card, controls })
    if (step === 'close') return false
    if (step === 'hideControls') setControls(false)
    else if (menu) setMenu(false)
    else setDismissed(true)
    return true
  })

  // With nothing over the picture the picture has the focus: a press on it pauses.
  const bare = !controls && !menu && !card && !(skip && !prefs?.skipIntros)
  useEffect(() => {
    if (bare) sendFocus(stage.current)
  }, [bare])

  const episode = item?.Type === 'Episode'
  return (
    <View style={styles.black}>
      <VideoView player={player} nativeControls={false} contentFit="contain" allowsPictureInPicture={false} style={StyleSheet.absoluteFill} />
      <Pressable ref={stage} focusable={bare} hasTVPreferredFocus accessibilityLabel={!paused ? t.playerControls.pause : t.playerControls.play} tvParallaxProperties={{ enabled: false }} onPress={toggle} style={StyleSheet.absoluteFill} />

      {(!prepared || status === 'opening') && (
        <Animated.View exiting={FadeOut.duration(500)} pointerEvents="none" style={[StyleSheet.absoluteFill, styles.black]}>
          <Loading label={t.player.loading} />
        </Animated.View>
      )}
      {buffering && status === 'playing' && <ActivityIndicator size="large" color={colors.foreground} style={StyleSheet.absoluteFill} />}

      {controls && prepared && item && !menu && !card && (
        <Animated.View entering={FadeIn.duration(200)} exiting={FadeOut.duration(260)} pointerEvents="box-none" style={StyleSheet.absoluteFill}>
          <LinearGradient colors={['rgba(0,0,0,0.7)', 'transparent']} style={styles.topShade} />
          <LinearGradient colors={['transparent', 'rgba(0,0,0,0.85)']} style={styles.footShade} />
          <View style={styles.heading}>
            <Txt variant="heading" numberOfLines={1}>
              {episode ? displayTitle(item) : item.Name}
            </Txt>
            {episode && <Txt color={colors.soft}>{episodeLabel(item, t)}</Txt>}
          </View>
          <View style={styles.foot}>
            <Timeline time={heading ?? time} buffered={player.bufferedPosition * 1000} length={length} segments={segments} playing={!paused} seeking={heading !== undefined} onPress={toggle} onFocusChange={setOnTimeline} />
            <TVFocusGuideView autoFocus style={styles.buttons}>
              <Button square quiet icon="captions" label={t.playerControls.audioAndSubtitles} onPress={() => setMenu(true)} />
              <Button square quiet icon="skip-back" label={t.title.startOver} onPress={() => seek(0)} />
              {next && <Button square quiet icon="skip-forward" label={t.player.nextEpisode} onPress={() => playNext(false)} />}
            </TVFocusGuideView>
          </View>
        </Animated.View>
      )}

      {skip && !prefs?.skipIntros && (
        <Animated.View entering={FadeIn.duration(240)} exiting={FadeOut.duration(200)} style={[styles.skip, controls && { bottom: 290 }]}>
          <Button label={t.player.skip[skip.kind]} icon="skip-forward" onPress={() => seek(skip.endMs)} preferred={!controls} />
        </Animated.View>
      )}
      {menu && prepared && <TrackMenu playback={playback} onDone={() => setMenu(false)} />}
      {card && next && <UpNext next={next} counts={autoplay && !waits} running={playing || status === 'ended'} asks={waits} onPlay={playNext} />}
    </View>
  )
}

/** Where the film is. With the focus it thickens; Left and Right (or a finger) move along it, a press pauses. */
function Timeline({
  time,
  buffered,
  length,
  segments,
  playing,
  seeking,
  onPress,
  onFocusChange,
}: {
  time: number
  buffered: number
  length: number
  segments: Segment[] | undefined
  playing: boolean
  seeking: boolean
  onPress: () => void
  onFocusChange: (on: boolean) => void
}) {
  const t = useWords()
  const lit = useSharedValue(0)
  useEffect(() => () => onFocusChange(false), [onFocusChange])
  const thick = useAnimatedStyle(() => ({ height: 8 + lit.get() * 8, borderRadius: 4 + lit.get() * 4 }))
  const knob = useAnimatedStyle(() => ({ opacity: lit.get(), transform: [{ scale: 0.6 + lit.get() * 0.4 }] }))
  const at = (ms: number): `${number}%` => `${length > 0 ? Math.min(100, Math.max(0, (ms / length) * 100)) : 0}%`
  return (
    // Left and Right belong to the film here, not to the focus.
    <TVFocusGuideView trapFocusLeft trapFocusRight>
      <Pressable
        accessibilityRole="adjustable"
        accessibilityLabel={t.playerControls.seek}
        accessibilityValue={{ text: t.playerControls.position(t.playerControls.duration(time / 1000), t.playerControls.duration(length / 1000)) }}
        hasTVPreferredFocus
        tvParallaxProperties={{ enabled: false }}
        onFocus={() => {
          lit.set(withTiming(1, QUICK))
          onFocusChange(true)
        }}
        onBlur={() => {
          lit.set(withTiming(0, QUICK))
          onFocusChange(false)
        }}
        onPress={onPress}
        style={styles.timeline}
      >
        <Icon solid name={playing ? 'pause' : 'play'} size={34} />
        <View style={styles.trackBox}>
          <Animated.View style={[styles.track, thick]}>
            <View style={[styles.part, { width: at(buffered), backgroundColor: 'rgba(255,255,255,0.25)' }]} />
            <View style={[styles.part, { width: at(time), backgroundColor: colors.foreground }]} />
            {segments?.map((s) => <View key={`${s.kind}${s.startMs}`} style={[styles.part, { left: at(s.startMs), width: 3, backgroundColor: 'rgba(0,0,0,0.6)' }]} />)}
          </Animated.View>
          <Animated.View style={[styles.knob, { left: at(time) }, knob]} />
          {seeking && (
            <View style={[styles.bubble, { left: at(time) }]}>
              <Txt variant="title" style={styles.numbers}>
                {clock(time)}
              </Txt>
            </View>
          )}
        </View>
        <Txt variant="label" style={styles.numbers}>
          {clock(time)} / {clock(length)}
        </Txt>
      </Pressable>
    </TVFocusGuideView>
  )
}

/** Audio beside subtitles, over the film, which goes on. Choosing closes nothing: both can be set. */
function TrackMenu({ playback, onDone }: { playback: ReturnType<typeof usePlayback>; onDone: () => void }) {
  const { prepared, audio, subtitle, chooseAudio, chooseSubtitle, words: t } = playback
  if (!prepared) return null
  const inOrder = <T extends { order: number }>(list: T[]) => [...list].sort((a, b) => a.order - b.order)
  return (
    <Animated.View entering={FadeInRight.duration(280)} exiting={FadeOut.duration(180)} style={styles.menu}>
      <TVFocusGuideView autoFocus trapFocusUp trapFocusDown trapFocusLeft trapFocusRight style={styles.columns}>
        <View style={styles.column}>
          <Txt variant="row" color={colors.muted} style={styles.columnTitle}>
            {t.playerControls.audio}
          </Txt>
          <Animated.ScrollView showsVerticalScrollIndicator={false} style={{ flexGrow: 0 }}>
            {inOrder(prepared.audio).map((o) => (
              <ListRow key={o.id} label={o.label} chosen={o.id === audio} preferred={o.id === audio} onPress={() => chooseAudio(o.id)} />
            ))}
          </Animated.ScrollView>
        </View>
        <View style={styles.column}>
          <Txt variant="row" color={colors.muted} style={styles.columnTitle}>
            {t.playerControls.subtitles}
          </Txt>
          <Animated.ScrollView showsVerticalScrollIndicator={false} style={{ flexGrow: 0 }}>
            <ListRow label={t.playerControls.subtitlesOff} chosen={subtitle < 0} onPress={() => chooseSubtitle(-1)} />
            {inOrder(prepared.subtitles).map((o) => (
              <ListRow key={o.id} label={o.label} chosen={o.id === subtitle} onPress={() => chooseSubtitle(o.id)} />
            ))}
          </Animated.ScrollView>
        </View>
      </TVFocusGuideView>
      <View style={{ flexDirection: 'row' }}>
        <Button quiet label={t.player.close} onPress={onDone} />
      </View>
    </Animated.View>
  )
}

/** The next episode, over the credits: by itself after a countdown, or once asked for. */
function UpNext({ next, counts, running, asks, onPlay }: { next: BaseItemDto; counts: boolean; running: boolean; asks: boolean; onPlay: (byItself: boolean) => void }) {
  const t = useWords()
  const [left, setLeft] = useState(COUNTDOWN_S)
  useEffect(() => {
    if (!counts || !running) return
    if (left <= 0) return onPlay(true)
    const timer = setTimeout(() => setLeft(left - 1), 1000)
    return () => clearTimeout(timer)
  }, [counts, running, left, onPlay])
  const image = artwork(next, 'landscape', 400)
  return (
    <Animated.View entering={FadeInRight.duration(420)} exiting={FadeOut.duration(200)} style={styles.upNext}>
      <Image source={image?.uri} placeholder={image?.blurhash ? { blurhash: image.blurhash } : undefined} contentFit="cover" style={styles.still} />
      <View style={{ flex: 1, gap: 10, justifyContent: 'center' }}>
        <Txt variant="small" color={colors.muted}>
          {asks ? t.player.stillWatching : counts ? `${t.player.upNext} · ${t.player.startsIn(left)}` : t.player.upNext}
        </Txt>
        <Txt variant="title" numberOfLines={2}>
          {episodeLabel(next, t)}
        </Txt>
        <View style={{ flexDirection: 'row' }}>
          <Button icon="play" label={t.player.playNow} onPress={() => onPlay(false)} preferred />
        </View>
      </View>
    </Animated.View>
  )
}

const styles = StyleSheet.create({
  black: { flex: 1, backgroundColor: '#000' },
  failed: { alignItems: 'center', justifyContent: 'center', gap: 40 },
  topShade: { position: 'absolute', top: 0, left: 0, right: 0, height: 280 },
  footShade: { position: 'absolute', bottom: 0, left: 0, right: 0, height: 460 },
  heading: { position: 'absolute', top: EDGE, left: GUTTER, right: GUTTER, gap: 6 },
  foot: { position: 'absolute', left: GUTTER, right: GUTTER, bottom: EDGE, gap: 26 },
  timeline: { height: 60, flexDirection: 'row', alignItems: 'center', gap: 30 },
  trackBox: { flex: 1, height: 60, justifyContent: 'center' },
  track: { overflow: 'hidden', backgroundColor: 'rgba(255,255,255,0.22)' },
  part: { position: 'absolute', top: 0, bottom: 0, left: 0 },
  knob: { position: 'absolute', width: 34, height: 34, marginLeft: -17, borderRadius: 17, backgroundColor: colors.foreground, shadowColor: '#000', shadowOpacity: 0.5, shadowRadius: 10, shadowOffset: { width: 0, height: 4 } },
  bubble: { position: 'absolute', bottom: 62, width: 180, marginLeft: -90, alignItems: 'center' },
  numbers: { fontVariant: ['tabular-nums'] },
  buttons: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  skip: { position: 'absolute', right: GUTTER, bottom: 120 },
  menu: { position: 'absolute', right: GUTTER, bottom: EDGE, width: 1040, maxHeight: 760, padding: 28, gap: 20, borderRadius: 32, backgroundColor: 'rgba(18,18,20,0.92)', borderWidth: 1, borderColor: colors.line },
  columns: { flexShrink: 1, flexDirection: 'row', gap: 28 },
  column: { flex: 1, gap: 12 },
  columnTitle: { paddingLeft: 26 },
  upNext: { position: 'absolute', right: GUTTER, bottom: EDGE + 20, width: 880, flexDirection: 'row', gap: 32, padding: 28, borderRadius: 32, backgroundColor: 'rgba(18,18,20,0.92)', borderWidth: 1, borderColor: colors.line },
  still: { width: 380, height: 214, borderRadius: RADIUS, backgroundColor: colors.card },
})
