import type { BaseItemDto } from '@jellyfin/sdk/lib/generated-client/models'
import { onlineManager } from '@tanstack/react-query'
import { afterAudioChange, engineTrackId, FRESH_ITEM_MS, REPORT_EVERY_MS, playProblem, subtitleChoiceOf, type TrackChoice } from '@zontv/core'
import type { MediaTracks } from 'expo-libvlc-player'
import { useCallback, useEffect, useRef, useState } from 'react'
import { askNow, itemQuery, rememberedTracks, rememberTracks } from './library'
import { PlaybackError, prepare, reporter, type Prepared } from './playback'
import { queryClient, refreshWatchState } from './queryClient'
import { useSession } from './session'
import { useWords, type Words } from './words'

/**
 * A title's playback as state, apart from any player chrome: what's chosen, what the engine
 * reports, and why it stopped. zon/ui native's VideoPlayer in watch/[id].tsx reads it, with the
 * tracks as core's TrackOption through adapter.ts.
 */

export type PlaybackStatus = 'preparing' | 'opening' | 'buffering' | 'playing' | 'paused' | 'ended' | 'failed'

export interface Failure {
  /** What to tell the viewer. */
  message: string
  /** The file itself failed on this device: the server's conversion may play. */
  offerConverted: boolean
}

function failureOf(error: unknown, t: Words): Failure {
  // No network at all: a cached title gets as far as asking the server, and that fails at once as
  // a network error, which would read as the server being down. Core's playProblem, as on the web,
  // says so first; nothing this device plays within the limit has words of its own.
  const online = onlineManager.isOnline()
  if (online && error instanceof PlaybackError && error.reason === 'nothingPlayable') return { message: t.player.limitFailed, offerConverted: false }
  const cause = error instanceof PlaybackError ? error.cause : error
  return { message: playProblem(cause, t, { online }), offerConverted: false }
}

/** `startMs`: where to start instead of the saved position (0: Start over). */
export function usePlayback(item: BaseItemDto | undefined, { startMs }: { startMs?: number } = {}) {
  const t = useWords()
  const user = useSession((s) => s.session?.userId)
  const [prepared, setPrepared] = useState<Prepared>()
  const [status, setStatus] = useState<PlaybackStatus>('preparing')
  const [failure, setFailure] = useState<Failure>()
  const [engineTracks, setEngineTracks] = useState<MediaTracks>()
  const [audio, setAudio] = useState<number>()
  const [subtitle, setSubtitle] = useState(-1)
  const [attempt, setAttempt] = useState<{ converted: boolean; n: number; fromMs?: number; audio?: number; subtitle?: number }>({ converted: false, n: 0, fromMs: startMs })
  const remembered = useRef<TrackChoice>({})

  // What the server is told: kept in a ref so the reports read the latest without restarting.
  // The time lives only here: libVLC reports it several times a second, and the chrome keeps its own.
  const now = useRef({ time: 0, paused: false, audio, subtitle, started: false })
  // Brought up to date after each render, before the effects below read it.
  useEffect(() => {
    now.current = { ...now.current, paused: status === 'paused', audio, subtitle }
  }, [status, audio, subtitle])

  // Asked again only for another title or another attempt: the words at the start are the ones
  // the menus keep, and a series' remembered tracks come with the item.
  useEffect(() => {
    if (!item) return
    let current = true
    // A new title starts from nothing: the last one's state would show until this one is ready.
    setStatus('preparing')
    setPrepared(undefined)
    setFailure(undefined)
    setEngineTracks(undefined)
    // Where to resume from the server as it is now, as on the web: the cached title may be from
    // before the last play (closed and opened again within minutes), and its position with it.
    // Offline, the cached one plays as before, at once (askNow: Watch's own useItem may hold a
    // refetch paused for the network, which a plain fetchQuery would wait on with no word why).
    // The request for the stream then fails into Try again.
    const fresh = askNow(queryClient, { ...itemQuery(item.Id, user), staleTime: FRESH_ITEM_MS }).catch(() => item)
    Promise.all([fresh, rememberedTracks(queryClient, item.SeriesId)])
      .then(([latest, choice]) => {
        remembered.current = choice
        return prepare(latest, choice, attempt)
      })
      .then((p) => {
        if (!current) return
        setPrepared(p)
        setAudio(p.startAudio)
        setSubtitle(p.startSubtitle)
        now.current.time = p.resumeMs
        setStatus('opening')
      })
      .catch((error: unknown) => {
        if (!current) return
        setFailure(failureOf(error, t))
        setStatus('failed')
      })
    return () => {
      current = false
    }
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- see above the effect
  }, [item?.Id, attempt])

  const report = useRef<ReturnType<typeof reporter>>(undefined)
  useEffect(() => {
    if (!prepared) return
    const r = reporter(prepared)
    report.current = r
    now.current.started = false
    const timer = setInterval(() => {
      const n = now.current
      if (n.started) void r.progress(n.time, n.paused, n.audio, n.subtitle)
    }, REPORT_EVERY_MS)
    return () => {
      clearInterval(timer)
      const n = now.current
      // Only once something played: a 0 from a stream still opening would wipe the saved position.
      if (n.started) void r.stopped(n.time, n.paused, n.audio, n.subtitle).then(() => refreshWatchState())
      // A conversion left while it opens: the server ends its job now rather than when it notices
      // the idle stream, told the resume point, never a 0.
      else if (prepared.delivery.kind === 'converted') void r.stopped(prepared.resumeMs, true, n.audio, n.subtitle)
    }
  }, [prepared])

  /**
   * Ask again from where it was: the same way, or as the server's conversion. Before anything
   * played, from where this attempt was to start (Start over stays at the beginning).
   */
  const retry = useCallback((converted = false) => {
    setAttempt((a) => ({ converted: converted || a.converted, n: a.n + 1, fromMs: now.current.started ? now.current.time : a.fromMs, audio: now.current.audio, subtitle: now.current.subtitle }))
  }, [])

  const chooseAudio = (index: number) => {
    if (!prepared) return
    const language = (i: number | undefined) => prepared.audio.find((a) => a.id === i)?.language
    const subtitleStreams = prepared.subtitleStreams
    const shown = subtitleStreams.findIndex((s) => s.Index === subtitle)
    const change = afterAudioChange({ subtitles: subtitleStreams.map(subtitleChoiceOf), shown, from: language(audio), to: language(index), remembered: remembered.current })
    const nextSubtitle = change.subtitle >= 0 ? (subtitleStreams[change.subtitle]?.Index ?? -1) : -1
    setAudio(index)
    setSubtitle(nextSubtitle)
    remembered.current = { ...remembered.current, ...change.remember }
    void rememberTracks(queryClient, prepared.item.SeriesId, change.remember)
    // A conversion carries one audio track: asked for again with the other one.
    if (prepared.delivery.kind === 'converted') setAttempt((a) => ({ converted: true, n: a.n + 1, fromMs: now.current.time, audio: index, subtitle: nextSubtitle }))
  }

  const chooseSubtitle = (index: number) => {
    if (!prepared) return
    setSubtitle(index)
    const stream = prepared.subtitleStreams.find((s) => s.Index === index)
    const change: TrackChoice = { subtitle: stream ? subtitleChoiceOf(stream) : 'off' }
    remembered.current = { ...remembered.current, ...change }
    void rememberTracks(queryClient, prepared.item.SeriesId, change)
    if (prepared.delivery.kind === 'converted') setAttempt((a) => ({ converted: true, n: a.n + 1, fromMs: now.current.time, audio, subtitle: index }))
  }

  // The engine's own track ids for what's chosen: a file's tracks by their order, the subtitle
  // files beside it after its own; a conversion has its own audio, and its one subtitle file
  // comes selected.
  const engineSelection =
    prepared && engineTracks && prepared.delivery.kind === 'file'
      ? {
          audio: audio === undefined ? undefined : engineTrackId(prepared.audioStreams, audio, engineTracks.audio),
          subtitle: subtitle < 0 ? -1 : engineTrackId(prepared.engineSubtitles, subtitle, engineTracks.subtitle),
        }
      : undefined

  /** What the engine reports, for its view's events. */
  const events = {
    onESAdded: setEngineTracks,
    onFirstPlay: () => {
      now.current.started = true
      setStatus('playing')
      void report.current?.started(now.current.time, false, now.current.audio, now.current.subtitle)
    },
    onBuffering: ({ value }: { value: number }) => setStatus((s) => (value < 100 ? (s === 'playing' || s === 'opening' ? 'buffering' : s) : s === 'buffering' ? 'playing' : s)),
    onPlaying: () => setStatus('playing'),
    onPaused: () => setStatus('paused'),
    onTimeChanged: ({ value }: { value: number }) => {
      now.current.time = value
    },
    // The end of the title: closed by the screen.
    onStopped: () => setStatus('ended'),
    // Never a silent close: the file failing here may play as the server's conversion. Anything
    // else failing is the server's or the connection's trouble (its ffmpeg, the tunnel), not the
    // limit. Once it has played, that's the stream stopping, with Try again going on from where
    // it stopped rather than turning every later try into a conversion (a file that played here
    // can play on this device). A conversion that never started (the server's ffmpeg failing to
    // start) can't be gone on with: it couldn't be played, as the web says too. Offline, that's
    // what's said, as when preparing (a conversion wouldn't reach the server either).
    onEncounteredError: () => {
      const started = now.current.started
      const file = prepared?.delivery.kind === 'file' && !started
      setFailure(
        !onlineManager.isOnline()
          ? { message: t.errors.offline, offerConverted: false }
          : { message: file ? t.player.fileFailed : started ? t.player.streamStopped : t.player.cannotPlay, offerConverted: file },
      )
      setStatus('failed')
    },
  }

  return { prepared, status, failure, audio, subtitle, chooseAudio, chooseSubtitle, retry, engineSelection, events, words: t }
}
