import { usePlayerEngine, usePlayerState, VideoPlayer, type PlayerEngine } from '@zonsh/ui-native'
import type { BaseItemDto } from '@jellyfin/sdk/lib/generated-client/models'
import { describeProblem, displayTitle, episodeLabel, nextUnattended, startedByItself, TICKS_PER_MS } from '@zontv/core'
import { LibVlcPlayerView, type LibVlcPlayerViewRef } from 'expo-libvlc-player'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { useEffect, useMemo, useRef, useState } from 'react'
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native'
import Animated, { FadeIn, FadeOut, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withSequence, withTiming } from 'react-native-reanimated'
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context'
import { Button, RoundButton } from '../../components/Button'
import { Art, TitleName } from '../../components/Picture'
import { Txt } from '../../components/Txt'
import { playerTrack } from '../../lib/adapter'
import { artwork, useEpisodeAfter, useItem, useMe, useProfilePrefs, useSegments } from '../../lib/library'
import { watchRoute } from '../../lib/routes'
import { useAnnounce } from '../../lib/useAnnounce'
import { usePictureScale } from '../../lib/usePictureScale'
import { usePlayback } from '../../lib/usePlayback'
import { useWords } from '../../lib/words'
import { colors } from '../../theme'

/**
 * The player measures its own edges: it lies on its side over a page that stands upright, whose
 * notch would otherwise be kept clear at the top instead of at the side.
 */
export default function Watch() {
  return (
    <SafeAreaProvider>
      <Player />
    </SafeAreaProvider>
  )
}

/**
 * The player: zon/ui native's VideoPlayer over libVLC. The playback itself (what to play, tracks,
 * reports, failures) is usePlayback's; the chrome's own state (time, buffering) is the engine's.
 */
function Player() {
  const { id, start } = useLocalSearchParams<{ id: string; start?: string }>()
  const router = useRouter()
  const { data: item, error, refetch, isFetching, fetchStatus } = useItem(id)
  // A link's start that isn't a time (a malformed deep link) is left out: the saved position plays.
  const from = start === undefined ? NaN : Number(start)
  const playback = usePlayback(item, { startMs: Number.isFinite(from) && from >= 0 ? from : undefined })
  const t = playback.words
  const close = () => router.back()

  // The title didn't load: offline, unreachable or gone say so (usePlayback's rule for its
  // failures), and it can be asked again, showing Loading meanwhile. Only with no title at all:
  // a background refetch that fails (back from the lock screen, on a network change) keeps the
  // title, and the player goes on where it is.
  if (error && !item && !isFetching) return <Failed message={describeProblem(error, t, { other: t.title.notLoaded })} onClose={close} onRetry={() => void refetch()} />
  // Offline with the title not in the cache (an episode opened from its show's list or Up next is
  // cached there, not as itself): the query waits rather than fails, so it says why. It loads by
  // itself once the phone is back online.
  if (!item && fetchStatus === 'paused') return <Failed message={t.errors.offline} onClose={close} onRetry={() => void refetch()} />
  if (playback.status === 'failed' && playback.failure) {
    const { message, offerConverted } = playback.failure
    return <Failed message={message} onClose={close} onRetry={() => playback.retry()} onConverted={offerConverted ? () => playback.retry(true) : undefined} />
  }
  if (!playback.prepared) return <Opening item={item} onClose={close} />
  return <Playing playback={playback} onClose={close} />
}

/**
 * Who's still there, across the player screens Up next replaces: how many episodes in a row
 * started by themselves, when the player was last touched, and the episode the countdown just
 * started (any other play was started by hand and counts from nothing).
 */
const unattended = { count: 0, lastTouch: 0, autoStarted: undefined as string | undefined }

/** How long before the end the Up next card shows (zon/ui native's default, given so the check below agrees). */
const UP_NEXT_LEAD_MS = 20_000

/**
 * Whether the Up next card is up, or a couple of seconds from it: VideoPlayer's own rule (its
 * upNextDue, not exported), at the credits where known, else UP_NEXT_LEAD_MS before the end.
 */
function upNextNear(state: { time: number; length: number; status: string }, creditsAt?: number): boolean {
  if (state.status === 'ended') return true
  if (state.length <= 0) return false
  const from = creditsAt !== undefined && creditsAt > 0 && creditsAt < state.length ? creditsAt : state.length - UP_NEXT_LEAD_MS
  return state.time >= from - 2000
}

/** The player's black screen before anything plays, with its way back: never a screen that can't be left. */
function PlayerScreen({ onClose, style, children }: { onClose: () => void; style?: StyleProp<ViewStyle>; children: React.ReactNode }) {
  const insets = useSafeAreaInsets()
  const t = useWords()
  return (
    <View style={[styles.black, style]}>
      {children}
      <View style={[styles.closeCorner, { top: insets.top + 12, left: Math.max(16, insets.left) }]}>
        <RoundButton icon="chevron-left" label={t.title.back} onPress={onClose} />
      </View>
    </View>
  )
}

/**
 * While a title gets ready: its art, dim, its name, and a line that breathes. What goes on behind
 * it (the connection's measure, the server's answer) is nobody's to know; it can be left meanwhile.
 */
function Opening({ item, onClose }: { item: BaseItemDto | undefined; onClose: () => void }) {
  const t = useWords()
  const still = useReducedMotion()
  const breath = useSharedValue(0.25)
  useEffect(() => {
    if (!still) breath.set(withRepeat(withSequence(withTiming(1, { duration: 1100 }), withTiming(0.25, { duration: 1100 })), -1))
  }, [still, breath])
  const line = useAnimatedStyle(() => ({ opacity: breath.get() }))
  return (
    <PlayerScreen onClose={onClose}>
      {item && (
        <Animated.View entering={FadeIn.duration(500)} style={StyleSheet.absoluteFill}>
          <Art item={item} width={900} />
          <View style={[StyleSheet.absoluteFill, styles.dim]} />
        </Animated.View>
      )}
      <View accessible accessibilityRole="progressbar" accessibilityLabel={[item?.Name, t.player.loading].filter(Boolean).join(', ')} style={{ alignItems: 'center', gap: 26 }}>
        {item && <TitleName item={item} width={280} height={110} />}
        <Animated.View style={[styles.line, line]} />
      </View>
    </PlayerScreen>
  )
}

/** Why it stopped, with what can be done: try again, or the server's conversion where the file failed here. */
function Failed({ message, onClose, onRetry, onConverted }: { message: string; onClose: () => void; onRetry?: () => void; onConverted?: () => void }) {
  const t = useWords()
  // Focus is on Back, where it was while it loaded: without this a screen reader says nothing of the failure.
  useAnnounce(message)
  return (
    <PlayerScreen onClose={onClose} style={{ padding: 32, gap: 24 }}>
      <Txt variant="row" accessibilityRole="none" style={styles.message}>
        {message}
      </Txt>
      <View style={{ flexDirection: 'row', gap: 12, flexWrap: 'wrap', justifyContent: 'center' }}>
        {onConverted && <Button kind="primary" label={t.player.tryConverted} onPress={onConverted} />}
        {onRetry && <Button kind={onConverted ? 'quiet' : 'primary'} icon="refresh-ccw" label={t.errors.retry} onPress={onRetry} />}
      </View>
    </PlayerScreen>
  )
}

function Playing({ playback, onClose }: { playback: ReturnType<typeof usePlayback>; onClose: () => void }) {
  const { prepared, audio, subtitle, engineSelection, events, words: t } = playback
  const router = useRouter()
  const player = useRef<LibVlcPlayerViewRef>(null)
  const item = prepared?.item
  const { state, events: chrome, dispatch } = usePlayerState({
    status: 'loading',
    time: prepared?.resumeMs ?? 0,
    length: Math.floor((item?.RunTimeTicks ?? 0) / TICKS_PER_MS),
  })
  const base = usePlayerEngine(state, dispatch, {
    play: () => player.current?.play(),
    pause: () => player.current?.pause(),
    seek: (ms) => player.current?.seek(ms),
  })
  const segments = useSegments(item?.Id ?? undefined).data
  // Built once per answer: a new list would have the engine load the files again.
  const slaves = useMemo(() => prepared?.slaves.map(({ url, selected }) => ({ source: url, type: 'subtitle' as const, selected })), [prepared])
  const prefs = useProfilePrefs().data
  const next = useEpisodeAfter(item).data
  // The profile's Jellyfin setting, which other Jellyfin apps follow too: off, the card waits for Play.
  const autoplay = useMe().data?.Configuration?.EnableNextEpisodeAutoPlay !== false
  // Its first picture is there: until then the title's own opening screen lies over the player.
  const [begun, setBegun] = useState(false)
  // A conversion's size is the server's to choose: only the engine knows it.
  const picture = usePictureScale(prepared?.delivery.kind === 'file' ? prepared.source.MediaStreams?.find((s) => s.Type === 'Video') : undefined)
  // A phone left playing (or someone asleep) would stream the whole season, on mobile data too,
  // and mark it all watched: after a few episodes that started by themselves, the card waits for
  // Play now and asks "Still watching?", as the web does.
  const [waits, setWaits] = useState(() => {
    if (!item?.Id || unattended.autoStarted !== item.Id) unattended.count = 0
    // Core's count: would the next episode, starting by itself, ask first?
    return nextUnattended(unattended.count, { byItself: true }).ask
  })
  useEffect(
    () => () => {
      if (item?.Id && unattended.autoStarted === item.Id) unattended.autoStarted = undefined
    },
    [item?.Id],
  )
  const touched = () => {
    unattended.lastTouch = Date.now()
    unattended.count = 0
    // Someone's there: this episode's countdown comes back. Only while the card isn't up yet: one
    // coming back on a card already shown would start the next episode at once.
    if (waits && !upNextNear(state, segments?.find((g) => g.kind === 'credits')?.startMs)) setWaits(false)
  }
  const playNext = (next: BaseItemDto) => {
    const byItself = startedByItself(Date.now(), unattended.lastTouch)
    unattended.count = nextUnattended(unattended.count, { byItself }).count
    unattended.autoStarted = byItself ? (next.Id ?? undefined) : undefined
    router.replace(watchRoute(next))
  }

  // The menus list the server's streams, named and ordered by core; choosing one is usePlayback's
  // (it remembers it, and asks a conversion again with it). The engine's own ids stay inside usePlayback.
  const engine: PlayerEngine = useMemo(
    () => ({
      ...base,
      state: {
        ...base.state,
        tracks: { audio: (prepared?.audio ?? []).map(playerTrack), subtitle: (prepared?.subtitles ?? []).map(playerTrack) },
        selected: { audio, subtitle },
      },
      selectTrack: (kind, id) => (kind === 'audio' ? playback.chooseAudio(id) : playback.chooseSubtitle(id)),
    }),
    // playback's choosers are new each render but read only state that's in the list.
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- see above
    [base, prepared, audio, subtitle],
  )

  // The title's end closes the player (an error never does: Watch says so), unless the Up next card
  // waits for Play there ("Still watching?", or the profile's autoplay off): VideoPlayer keeps it
  // up after the end, and it stays until Play, Back or Close.
  const cardWaits = item?.Type === 'Episode' && !!next && (waits || !autoplay)
  useEffect(() => {
    if (playback.status === 'ended' && !cardWaits) router.back()
  }, [playback.status, cardWaits, router])

  // Skip intros on their own, where the profile asked for it (the web's setting): once per segment.
  const skipped = useRef(new Set<number>())
  useEffect(() => {
    if (!prefs?.skipIntros || !segments) return
    const intro = segments.find((g) => g.kind === 'intro' && state.time >= g.startMs && state.time < g.endMs - 1000)
    if (!intro || skipped.current.has(intro.startMs)) return
    skipped.current.add(intro.startMs)
    base.seek(intro.endMs)
  }, [prefs?.skipIntros, segments, state.time, base])

  if (!prepared || !item) return null
  const episode = item.Type === 'Episode'
  const credits = segments?.find((g) => g.kind === 'credits')
  const nextImage = next ? artwork(next, 'landscape', 320) : undefined

  return (
    // Any touch on the player (its controls, a seek, a track, Close) says someone is there.
    <View style={styles.screen} onTouchStartCapture={touched}>
      <VideoPlayer
        engine={engine}
        fullscreen
        title={episode ? displayTitle(item) : (item.Name ?? '')}
        subtitle={episode ? episodeLabel(item, t) : undefined}
        labels={t.controls}
        onBack={onClose}
        segments={segments}
        onPictureInPicture={() => void player.current?.startPictureInPicture()}
        upNext={
          episode && next
            ? {
                title: next.Name ?? '',
                // Waiting, the card says why it doesn't count down.
                subtitle: waits ? `${episodeLabel(next, t)} · ${t.player.stillWatching}` : episodeLabel(next, t),
                image: nextImage?.uri,
                leadMs: UP_NEXT_LEAD_MS,
                creditsAt: credits?.startMs,
                countdown: autoplay && !waits ? undefined : 0,
                onPlay: () => playNext(next),
              }
            : undefined
        }
      >
        <View style={{ flex: 1 }} onLayout={picture.onLayout}>
          <LibVlcPlayerView
            // A new source (a retry, the conversion, another audio in it) is a new player.
            key={prepared.playSessionId}
            ref={player}
            style={{ flex: 1 }}
            source={prepared.delivery.url}
            time={prepared.resumeMs}
            tracks={engineSelection}
            // Subtitle files the engine loads beside the video: those kept beside it, or a conversion's chosen one.
            slaves={slaves}
            rate={state.rate}
            scale={picture.scale}
            // Bigger network buffer: a whole Blu-ray bitrate over Wi-Fi or from away.
            options={['--network-caching=3000']}
            pictureInPicture
            playInBackground={false}
            onESAdded={events.onESAdded}
            // Both sides hear libVLC: usePlayback for reports and failures, the chrome for its time
            // and buffering. Written out, so a payload either side doesn't expect is a type error.
            onFirstPlay={(e) => {
              events.onFirstPlay()
              setBegun(true)
              picture.onVideo(e.video)
              chrome.onFirstPlay(e)
            }}
            onBuffering={(e) => {
              events.onBuffering(e)
              chrome.onBuffering(e)
            }}
            onPlaying={() => {
              events.onPlaying()
              chrome.onPlaying()
            }}
            onPaused={() => {
              events.onPaused()
              chrome.onPaused()
            }}
            onTimeChanged={(e) => {
              events.onTimeChanged(e)
              chrome.onTimeChanged(e)
            }}
            onStopped={() => {
              events.onStopped()
              chrome.onStopped()
            }}
            onEncounteredError={(e) => {
              events.onEncounteredError()
              chrome.onEncounteredError(e)
            }}
          />
        </View>
      </VideoPlayer>
      {!begun && (
        <Animated.View exiting={FadeOut.duration(450)} style={StyleSheet.absoluteFill}>
          <Opening item={item} onClose={onClose} />
        </Animated.View>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  black: { flex: 1, backgroundColor: '#000', alignItems: 'center', justifyContent: 'center' },
  screen: { flex: 1, backgroundColor: '#000' },
  message: { textAlign: 'center', maxWidth: 520 },
  closeCorner: { position: 'absolute' },
  dim: { backgroundColor: 'rgba(0,0,0,0.68)' },
  line: { width: 64, height: 3, borderRadius: 1.5, backgroundColor: colors.foreground },
})
