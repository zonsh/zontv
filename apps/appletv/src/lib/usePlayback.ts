import type { BaseItemDto } from '@jellyfin/sdk/lib/generated-client/models'
import { onlineManager } from '@tanstack/react-query'
import { afterAudioChange, avPlayerTrack, FRESH_ITEM_MS, needsServer, playProblem, REPORT_EVERY_MS, subtitleChoiceOf, type TrackChoice } from '@zontv/core'
import { useEventListener } from 'expo'
import { useVideoPlayer, type VideoPlayer } from 'expo-video'
import { useCallback, useEffect, useRef, useState } from 'react'
import { askNow, itemQuery, rememberedTracks, rememberTracks } from './library'
import { PlaybackError, prepare, reporter, type Prepared } from './playback'
import { queryClient, refreshWatchState } from './queryClient'
import { useSession } from './session'
import { useWords, type Words } from './words'

/**
 * A title's playback as state, apart from the controls over it: the same steps as the phone app's
 * (its usePlayback), with AVPlayer in libVLC's place.
 */

export type PlaybackStatus = 'preparing' | 'opening' | 'playing' | 'ended' | 'failed'

export interface Failure {
  message: string
  /** What the server sent as it is failed here: its conversion may play. */
  offerConverted: boolean
}

function failureOf(error: unknown, t: Words): Failure {
  const online = onlineManager.isOnline()
  if (online && error instanceof PlaybackError && error.reason === 'nothingPlayable') return { message: t.player.limitFailed, offerConverted: false }
  return { message: playProblem(error instanceof PlaybackError ? error.cause : error, t, { online }), offerConverted: false }
}

interface Attempt {
  converted: boolean
  n: number
  fromMs?: number
  audio?: number
  subtitle?: number
}

/** `startMs`: where to start instead of the saved position (0: Start over). */
export function usePlayback(item: BaseItemDto | undefined, { startMs }: { startMs?: number } = {}) {
  const t = useWords()
  const user = useSession((s) => s.session?.userId)
  const [prepared, setPrepared] = useState<Prepared>()
  const [status, setStatus] = useState<PlaybackStatus>('preparing')
  const [buffering, setBuffering] = useState(false)
  const [playing, setPlaying] = useState(false)
  const [failure, setFailure] = useState<Failure>()
  const [audio, setAudio] = useState<number>()
  const [subtitle, setSubtitle] = useState(-1)
  const [time, setTime] = useState(0)
  const [attempt, setAttempt] = useState<Attempt>({ converted: false, n: 0, fromMs: startMs })
  const remembered = useRef<TrackChoice>({})

  // Read by the reports and the listeners, which are set up once.
  const now = useRef({ time: 0, playing: false, audio, subtitle, started: false })
  useEffect(() => {
    now.current = { ...now.current, playing, audio, subtitle }
  }, [playing, audio, subtitle])

  const player = useVideoPlayer(null, (p) => {
    p.timeUpdateEventInterval = 0.5
    // The viewer's jump lands where it was shown to, not on the nearest whole picture seconds off.
    p.seekTolerance = { toleranceBefore: 1, toleranceAfter: 1 }
  })

  useEffect(() => {
    if (!item) return
    let current = true
    setStatus('preparing')
    setPrepared(undefined)
    setFailure(undefined)
    // Where to resume from the server as it is now: the cached title may be from before the last play.
    const fresh = askNow(queryClient, { ...itemQuery(item.Id, user), staleTime: FRESH_ITEM_MS }).catch(() => item)
    Promise.all([fresh, rememberedTracks(queryClient, item.SeriesId)])
      .then(([latest, choice]) => {
        remembered.current = choice
        return prepare(latest, choice, attempt)
      })
      .then(async (p) => {
        if (!current) return
        now.current = { ...now.current, time: p.resumeMs, started: false }
        setPrepared(p)
        setAudio(p.startAudio)
        setSubtitle(p.startSubtitle)
        setTime(p.resumeMs)
        setStatus('opening')
        await player.replaceAsync({
          uri: p.delivery.url,
          contentType: p.delivery.kind === 'converted' ? 'hls' : 'progressive',
          metadata: { title: p.item.Name ?? undefined, artist: p.item.SeriesName ?? undefined },
        })
        if (!current) return
        if (p.resumeMs > 0) player.currentTime = p.resumeMs / 1000
        player.play()
      })
      .catch((error: unknown) => {
        if (!current) return
        setFailure(failureOf(error, t))
        setStatus('failed')
      })
    return () => {
      current = false
    }
    // Asked again only for another title or attempt: the words at the start are the menus' own.
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- see above
  }, [item?.Id, attempt])

  const report = useRef<ReturnType<typeof reporter>>(undefined)
  useEffect(() => {
    if (!prepared) return
    const r = reporter(prepared)
    report.current = r
    const timer = setInterval(() => {
      const n = now.current
      if (n.started) void r.progress(n.time, !n.playing, n.audio, n.subtitle)
    }, REPORT_EVERY_MS)
    return () => {
      clearInterval(timer)
      const n = now.current
      // Only once something played: a 0 from a stream still opening would wipe the saved position.
      if (n.started) void r.stopped(n.time, !n.playing, n.audio, n.subtitle).then(refreshWatchState)
      // The server ends a conversion left while it opens now, not when it notices the idle stream.
      else if (prepared.delivery.kind === 'converted') void r.stopped(prepared.resumeMs, true, n.audio, n.subtitle)
    }
  }, [prepared])

  // The player's own tracks for what's chosen (core's avPlayerTrack), set again when it lists
  // them: a moment after a stream opens.
  const [listed, setListed] = useState(0)
  useEventListener(player, 'availableSubtitleTracksChange', () => setListed((n) => n + 1))
  useEventListener(player, 'availableAudioTracksChange', () => setListed((n) => n + 1))
  useEffect(() => {
    if (prepared && status === 'playing') player.subtitleTrack = avPlayerTrack(prepared.engineSubtitles, subtitle, player.availableSubtitleTracks) ?? null
  }, [prepared, status, subtitle, player, listed])
  useEffect(() => {
    // A repackaged stream carries the one audio track asked for; a file has them all.
    if (!prepared || status !== 'playing' || audio === undefined || prepared.delivery.kind !== 'file') return
    const track = avPlayerTrack(prepared.audioStreams, audio, player.availableAudioTracks)
    if (track) player.audioTrack = track
  }, [prepared, status, audio, player, listed])

  useEventListener(player, 'playingChange', ({ isPlaying }) => {
    setPlaying(isPlaying)
    now.current.playing = isPlaying
    if (!isPlaying || now.current.started) return
    now.current.started = true
    setStatus('playing')
    void report.current?.started(now.current.time, false, now.current.audio, now.current.subtitle)
  })
  useEventListener(player, 'timeUpdate', ({ currentTime }) => {
    // Before it has started the player is at 0, not yet at the place to resume from.
    if (!now.current.started) return
    now.current.time = currentTime * 1000
    setTime(currentTime * 1000)
  })
  useEventListener(player, 'playToEnd', () => setStatus('ended'))
  useEventListener(player, 'statusChange', ({ status: engine }) => {
    setBuffering(engine === 'loading')
    if (engine !== 'error') return
    const { started } = now.current
    // What came as the file, or copied from it, may play once the server converts the picture too.
    const offerConverted = !!prepared && !started && !attempt.converted && prepared.delivery.kind === 'file'
    setFailure(
      onlineManager.isOnline()
        ? { message: offerConverted ? t.player.fileFailed : started ? t.player.streamStopped : t.player.cannotPlay, offerConverted }
        : { message: t.errors.offline, offerConverted: false },
    )
    setStatus('failed')
  })

  /** Again from where it was, the same way or as the server's conversion. */
  const retry = useCallback((converted = false) => {
    setAttempt((a) => ({ converted: converted || a.converted, n: a.n + 1, fromMs: now.current.started ? now.current.time : a.fromMs, audio: now.current.audio, subtitle: now.current.subtitle }))
  }, [])
  const askAgain = (tracks: Pick<Attempt, 'audio' | 'subtitle'>) => setAttempt((a) => ({ ...a, ...tracks, n: a.n + 1, fromMs: now.current.time }))

  const seek = useCallback(
    (ms: number) => {
      player.currentTime = ms / 1000
      now.current.time = ms
      setTime(ms)
    },
    [player],
  )

  const chooseAudio = (index: number) => {
    if (!prepared || index === audio) return
    const language = (i: number | undefined) => prepared.audio.find((a) => a.id === i)?.language
    const streams = prepared.subtitleStreams
    const change = afterAudioChange({
      subtitles: streams.map(subtitleChoiceOf),
      shown: streams.findIndex((s) => s.Index === subtitle),
      from: language(audio),
      to: language(index),
      remembered: remembered.current,
    })
    const next = change.subtitle >= 0 ? (streams[change.subtitle]?.Index ?? -1) : -1
    remembered.current = { ...remembered.current, ...change.remember }
    rememberTracks(queryClient, prepared.item.SeriesId, change.remember)
    if (prepared.delivery.kind === 'converted' || needsServer({ streams, delivery: prepared.delivery, shown: subtitle, next })) return askAgain({ audio: index, subtitle: next })
    setAudio(index)
    setSubtitle(next)
  }

  /** `index`: the stream, or -1 for none. */
  const chooseSubtitle = (index: number) => {
    if (!prepared || index === subtitle) return
    const streams = prepared.subtitleStreams
    const stream = streams.find((s) => s.Index === index)
    const change: TrackChoice = { subtitle: stream ? subtitleChoiceOf(stream) : 'off' }
    remembered.current = { ...remembered.current, ...change }
    rememberTracks(queryClient, prepared.item.SeriesId, change)
    if (needsServer({ streams, delivery: prepared.delivery, shown: subtitle, next: index })) return askAgain({ audio, subtitle: index })
    setSubtitle(index)
  }

  return { player: player as VideoPlayer, prepared, status, buffering, playing, failure, time, audio, subtitle, chooseAudio, chooseSubtitle, seek, retry, words: t }
}
