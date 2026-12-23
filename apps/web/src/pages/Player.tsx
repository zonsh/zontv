import type { BaseItemDto } from '@jellyfin/sdk/lib/generated-client/models'
import { onlineManager, useQueryClient } from '@tanstack/react-query'
import { Alert, AlertAction, AlertDescription, AlertTitle, Button, Display, toast, VideoPlayer } from '@zonsh/ui'
import type Hls from 'hls.js/light'
import { AlertIcon, ArrowLeftIcon } from 'licht-icons/react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router'
import { PartyCorner } from '../components/PartyCorner'
import { Picture } from '../components/Picture'
import { TitleLogo } from '../components/TitleLogo'
import { getT, useT } from '../i18n'
import { unrouted, useAtHome } from '../lib/atHome'
import { maxStreamingBitrate } from '../lib/bandwidth'
import { useEpisodeList } from '../lib/episodeList'
import { describeProblem, quietly } from '../lib/errors'
import { detailsPath, watchPath } from '../lib/routes'
import { displayTitle, episodeLabel, isolated } from '../lib/format'
import { homeLoader, playFile } from '../lib/homeStream'
import { partyPlay, useParty } from '../lib/party'
import { followParty } from '../lib/partyPlayer'
import { createReporter, type PlaybackSource } from '../lib/playback'
import { SUBTITLE_SCALE, usePreferences, useTrackMemory } from '../lib/preferences'
import { saveTrackChoice, useMe } from '../lib/profile'
import { itemQuery, refreshWatchState, useHeroImage, useItem } from '../lib/queries'
import { serverName } from '../lib/session'
import { trickplayPreviews, useNextEpisode, useSkips } from '../lib/timeline'
import { afterAudioChange, idOf, nextUnattended, reencodesVideo, REPORT_EVERY_MS, startedByItself, type TrackChoice } from '@zontv/core'
import { useDocumentTitle } from '../lib/useDocumentTitle'
import { keptQuality, prepareNext, streamBitrate, type PlayerSetup, type PlayerVersion } from '../lib/versions'
import { QUALITY_KEY, VOLUME_KEY, store, stored } from '../lib/deviceStorage'
import { PARTY_QUALITY, usePlaybackSetup, type Prepared } from '../lib/usePlaybackSetup'
import { useMediaSession } from '../lib/useMediaSession'
import { PlaybackDetails } from '../components/player/PlaybackDetails'
import { StillWatching } from '../components/player/StillWatching'
import { UpNext } from '../components/player/UpNext'
import { boxApp, isTv } from '../tv/detect'
import { usePlayerRemote } from '../tv/playerRemote'
import { leavePage } from '../tv/spatial'

/** How long an episode plays before the next one's subtitles are prepared. */
const PREPARE_NEXT_MS = 2 * 60_000

/** The other versions are asked for once the first can play, or after this long if it's slow to (ms). */
const ALL_VERSIONS_MS = 8000

/**
 * Once a source the video is about to load plays (its loadstart, then playing: the one playing now
 * may stall and play on before), or after ALL_VERSIONS_MS whatever happens.
 */
function startedPlaying(el: HTMLVideoElement | null | undefined): Promise<void> {
  return new Promise((resolve) => {
    if (!el) return resolve()
    const done = () => {
      clearTimeout(timer)
      el.removeEventListener('loadstart', loading)
      el.removeEventListener('playing', done)
      resolve()
    }
    const loading = () => el.addEventListener('playing', done, { once: true })
    const timer = setTimeout(done, ALL_VERSIONS_MS)
    el.addEventListener('loadstart', loading, { once: true })
  })
}
/** The longest gap before a converted stream's first picture that the playhead jumps (s). */
const START_GAP_S = 8
/** How far a stream that broke and was given another go must play on before a new break counts as new. */
const RECOVERED_AFTER_S = 10

// Converted streams (HLS) come through hls.js wherever the browser lets it feed the video (Media
// Source Extensions): it starts where it's told, where Chrome's own HLS first fetches the stream's
// beginning, so the server converts from 0:00 and then again from the right moment. Safari keeps
// its own, which AirPlay goes by; an iPhone without Media Source has only that.
const nativeHls = document.createElement('video').canPlayType('application/vnd.apple.mpegurl') !== ''
const safari = nativeHls && !/chrome|chromium|crios|edg|android/i.test(navigator.userAgent)
const hlsJs = !safari && (typeof window.MediaSource !== 'undefined' || 'ManagedMediaSource' in window)
/** Whether this address is a converted stream that hls.js feeds. */
const viaHlsJs = (src: string) => hlsJs && src.includes('.m3u8')
const loadHls = () => import('hls.js/light')
/** How long the player may stay in the background before its stream ends (it resumes on return). */
// The Fire TV and Android TV apps give the picture and sound back at once: those boxes have one decoder to share.
const BACKGROUND_STOP_MS = boxApp ? 0 : 60_000
/** How long after that return it plays on by itself. */
const WAKE_MS = 20_000

export function Player() {
  const t = useT()
  const { id } = useParams()
  const navigate = useNavigate()
  const qc = useQueryClient()
  const { data: item, error: itemError, fetchStatus: itemFetchStatus, refetch: refetchItem } = useItem(id)
  const video = useRef<HTMLVideoElement>(null)
  // The last title's setup holds the player (paused, a spinner over it) until the next one's is
  // ready: full screen, the volume and the keyboard focus carry over.
  const [prepared, setPrepared] = useState<Prepared>()
  // Every version of the title, once the first plays (the menus start with what plays).
  const [allVersions, setAllVersions] = useState<{ setup: PlayerSetup; versions: PlayerVersion[] }>()
  // Each version's source by its address, for whichever one is playing.
  const sources = useRef(new Map<string, PlaybackSource>())
  /** The versions offered now, for what is asked later. */
  const offeredNow = useRef<PlayerVersion[]>([])
  const back = useRef<HTMLButtonElement>(null)
  const itemId = item?.Id
  // The title now, for handlers set up once.
  const itemNow = useRef(itemId)
  useEffect(() => {
    itemNow.current = itemId
  })
  const setup = prepared && prepared.id === itemId ? prepared.setup : undefined
  // The subtitle track shown, by its place in setup.tracks (-1: off).
  const [subtitle, setSubtitle] = useState(-1)
  // Subtitles that come only burnt into the picture (a DVD's) play in versions of their own: the
  // ones switched to, with the track they have burnt in (-1: none, back from such a track), for
  // which setup, in which audio, and from where they carry on.
  const [switched, setSwitched] = useState<{ setup: PlayerSetup; track: number; audio: string; versions: PlayerVersion[]; at: number }>()
  // The latest switch asked for: one overtaken by another is dropped.
  const switches = useRef(0)
  // Where the stream picks up after a switch, and whether it plays on: read once its new source loads.
  const pendingResume = useRef<{ at: number; play: boolean }>(undefined)
  /** Back from the background where it played: until when it plays on as the new stream can (below). */
  const wake = useRef(0)
  /** Where it was as it went to the background, for the setup on return. */
  const parkedAt = useRef<{ id: string; time: number }>(undefined)
  /** Asked for again in the middle of the title (its way here changed): on from wherever it is by then. */
  const carryOn = useRef<string>(undefined)
  /** The tracks chosen in this title, for that. */
  const chosen = useRef<{ id?: string; tracks: TrackChoice }>({ tracks: {} })
  // The address the player last handed to `attach`: hls.js plays from a blob: address instead.
  const attachedSrc = useRef<string>(undefined)
  // Whether this title's picture has shown: a stream that breaks after that is no title the server can't prepare.
  const hasPlayed = useRef(false)
  const [audio, setAudio] = useState<string>()
  const [error, setError] = useState<string>()
  // Raised by Try again: the setup is asked for again.
  const [attempt, setAttempt] = useState(0)
  const [ready, setReady] = useState(false)
  // At the end without credits the server knows of: the next episode after a countdown.
  const [upNext, setUpNext] = useState(false)
  // Several episodes in a row without a touch: whether anyone is still there.
  const [asking, setAsking] = useState(false)
  // The version playing now, and (for an admin, with I) how it reaches this device.
  const [playing, setPlaying] = useState<PlaybackSource>()
  const [info, setInfo] = useState(false)
  const reporter = useRef<ReturnType<typeof createReporter>>(undefined)
  const [shownId, setShownId] = useState(id)
  if (shownId !== id) {
    setShownId(id)
    setError(undefined)
    setReady(false)
    setUpNext(false)
    setAsking(false)
  }

  const { data: next } = useNextEpisode(item)
  // In a watch party the group moves on, and everyone's player with it (PartyNavigator).
  const partyOn = useParty((s) => !!s.groupId)
  const inParty = useParty((s) => !!s.groupId && !!itemId && s.queue?.itemId === itemId)
  // Another episode replaces this one in history, so Back still leads to where playback started.
  const play = (episodeId: string) =>
    partyOn ? void partyPlay(episodeId).catch(quietly('playing the next episode in the party')) : navigate(watchPath(episodeId), { replace: true })
  // Opened in a new tab or from a link, there's no page before the player: Back goes to the title's.
  const leave = () => {
    // On a TV past the page's history guard (src/tv/spatial).
    if (((window.history.state as { idx?: number } | null)?.idx ?? 0) > 0) {
      if (isTv) leavePage((delta) => navigate(delta))
      else navigate(-1)
    } else navigate(item ? detailsPath(item) : '/', { replace: true })
  }
  // On a TV the remote's keys: OK, the arrows, Back and its media keys (src/tv/playerRemote).
  usePlayerRemote(isTv, leave)

  // Moving on over the credits finishes this episode: the server counts it as watched, though its
  // credits may start before the share of the runtime it wants to see.
  const finished = useRef(false)
  // Episodes that started by themselves since the last touch or key.
  const unattended = useRef(0)
  const lastPress = useRef(0)
  useEffect(() => {
    const press = () => {
      lastPress.current = performance.now()
      unattended.current = 0
    }
    window.addEventListener('pointerdown', press, true)
    window.addEventListener('keydown', press, true)
    return () => {
      window.removeEventListener('pointerdown', press, true)
      window.removeEventListener('keydown', press, true)
    }
  }, [])
  /** On to the next episode: asked for, or by itself (a countdown) — then, every few, a question first. */
  const advance = (overCredits: boolean) => {
    if (!next) return
    // How many in a row is core's (the phone counts the same way).
    const step = nextUnattended(unattended.current, { byItself: startedByItself(performance.now(), lastPress.current) })
    // Watching together, someone is there.
    if (step.ask && !partyOn) {
      video.current?.pause()
      setUpNext(false)
      setAsking(true)
      return
    }
    unattended.current = step.count
    finished.current = overCredits
    play(idOf(next))
  }

  const episodeList = useEpisodeList(item)
  // Jellyfin's autoplay setting (the profile's, so other apps agree); ZonTV's own for the rest.
  const autoplay = useMe().data?.Configuration?.EnableNextEpisodeAutoPlay ?? true
  const skipIntros = usePreferences((p) => p.skipIntros)
  const subtitleSize = usePreferences((p) => p.subtitleSize)
  const skips = useSkips(id, { playNext: next ? () => advance(true) : undefined, autoplay, skipIntros })
  // Whether subtitles are on, for the timer that prepares the next episode's, and which: the
  // server hears it with each report.
  const subtitlesOn = useRef(false)
  const subtitleShown = useRef(-1)
  useEffect(() => {
    subtitlesOn.current = subtitle >= 0
    subtitleShown.current = subtitle
  }, [subtitle])

  // Measure the connection while the title loads, not after.
  useEffect(() => {
    maxStreamingBitrate()
  }, [])

  // The title's setup: what plays first, and the menus.
  usePlaybackSetup(itemId, attempt, (ready) => {
    pendingResume.current = undefined
    switches.current++
    setSubtitle(ready.setup.subtitle)
    setAudio(ready.setup.defaultAudio)
    // Back from the background: where it was, which the server doesn't keep near a title's start.
    const el = video.current
    if (el && carryOn.current === ready.id) {
      parkedAt.current = { id: ready.id, time: el.currentTime }
      if (el.paused) ready = { ...ready, paused: true }
    }
    carryOn.current = undefined
    const at = parkedAt.current
    parkedAt.current = undefined
    setPrepared(at && at.id === ready.id ? { ...ready, startAt: at.time } : ready)
  }, setError, () => (chosen.current.id === itemId ? chosen.current.tracks : {}))

  // The burnt-in versions in place, for this setup; else the setup's own.
  const here = switched && switched.setup === setup ? switched : undefined
  const burning = here ? here.track : (setup?.burning ?? -1)
  // What plays first: hls.js feeds just that one (below).

  /**
   * Subtitles that come only burnt into the picture, or back from them: the versions with them (or
   * without), in the audio playing, from the same moment. `before` is the track that showed, put
   * back where the versions can't be had.
   */
  const switchSubtitles = (track: number, audioLabel: string | undefined, before: number) => {
    if (!setup) return
    const target = track >= 0 && setup.burned[track] ? track : -1
    const label = audioLabel ?? audio ?? setup.defaultAudio
    // Already in place, in this audio (the menu switches among the versions it has itself).
    if (target === burning && (!here || here.versions.some((v) => v.audio === label))) return
    const n = ++switches.current
    const { first, all } = setup.versionsWith(target, label)
    first
      .then((versions) => {
        if (n !== switches.current) return
        const el = video.current
        const at = el?.currentTime ?? 0
        pendingResume.current = { at, play: !!el && !el.paused && !el.ended }
        setSwitched({ setup, track: target, audio: label, versions, at })
        // The other audio and qualities with them, once the new picture plays: their questions
        // don't hold it up. The menus fill in.
        return startedPlaying(el).then(() => (n === switches.current ? all() : undefined)).then((every) => {
          if (!every) return
          if (n === switches.current) setSwitched((s) => (s && s.setup === setup && s.track === target ? { ...s, versions: every } : s))
        })
      })
      .catch(() => {
        if (n !== switches.current) return
        setSubtitle(before)
        toast.error(getT().player.subtitlesFailed)
      })
  }

  /**
   * Away from home in the middle of the title: whether what plays may go on out here. A file chosen
   * for the home network may be more than this connection carries, or the account may use; then the
   * title is set up anew, and carries on from where it is by then.
   */
  const goesOn = async (src: string): Promise<boolean> => {
    const most = await maxStreamingBitrate()
    const version = offeredNow.current.find((v) => v.src === src)
    if (!version || version.qualityId !== 'auto' || (streamBitrate(version.source) ?? 0) <= most) return true
    carryOn.current = itemNow.current
    setAttempt((n) => n + 1)
    return false
  }

  /**
   * Each version the player loads: a converted stream through hls.js, from where it's to start
   * (the first piece it fetches is that one), the rest the browser opens itself.
   */
  const attach = (el: HTMLVideoElement, { src }: { src: string }, startTime: number) => {
    attachedSrc.current = src
    // Over the home network where it can, and on from the public address should that end (homeStream.ts).
    if (!viaHlsJs(src)) return playFile(el, src, startTime, { goesOn: () => goesOn(src), over: (was) => (pendingResume.current = was) })
    let hls: Hls | undefined
    let gone = false
    // A stream that breaks gets one more go (the network, or the decoder); then it says so. Each
    // break its own, but only once the picture has played on well past where it broke: a piece
    // arriving isn't enough, as the one at the playhead comes in fine right after a recovery, and a
    // part that always fails would otherwise be retried for ever, frozen, with nothing said. A
    // dropout an hour later is a new one, not the same one twice.
    let recoveredAt: number | undefined
    const playedOn = () => {
      if (recoveredAt !== undefined && el.currentTime >= recoveredAt + RECOVERED_AFTER_S) recoveredAt = undefined
    }
    el.addEventListener('timeupdate', playedOn)
    // Its light build is enough, at two thirds the size: subtitles always come as files of their own
    // (deviceProfile.ts), a conversion carries one audio track, and nothing here is DRM'd.
    loadHls().then(
      ({ default: Hls }) => {
        if (gone) return
        hls = new Hls({ startPosition: startTime, loader: homeLoader(Hls) })
        hls.on(Hls.Events.ERROR, (_event, data) => {
          if (!data.fatal) return
          const recovered = recoveredAt !== undefined
          if (!recovered && data.type === Hls.ErrorTypes.MEDIA_ERROR) {
            recoveredAt = el.currentTime
            hls?.recoverMediaError()
          } else if (!recovered && data.type === Hls.ErrorTypes.NETWORK_ERROR) {
            recoveredAt = el.currentTime
            hls?.startLoad()
          } else {
            // Why, as near as it's known: no connection, a stream that broke off (it had played,
            // or the network failed it), or a title the server couldn't prepare at all.
            const t = getT()
            if (!onlineManager.isOnline()) setError(t.errors.offline)
            else if (hasPlayed.current || data.type === Hls.ErrorTypes.NETWORK_ERROR) setError(t.player.streamStopped)
            else setError(t.player.cannotPlay)
          }
        })
        // A conversion started mid-way begins at the next keyframe, a few seconds after where it was
        // asked to: the playhead waits in front of that gap, which hls.js only jumps at the start
        // up to 2 s. Onto the picture, then.
        hls.on(Hls.Events.FRAG_BUFFERED, () => {
          const { buffered } = el
          const ahead = buffered.length ? buffered.start(0) - el.currentTime : 0
          if (ahead > 0 && ahead <= START_GAP_S) el.currentTime = buffered.start(0)
        })
        hls.loadSource(src)
        hls.attachMedia(el)
      },
      // The player's own part, not the title: it didn't come over the network.
      () => !gone && setError(onlineManager.isOnline() ? getT().errors.partNotLoaded : getT().errors.offline),
    )
    return () => {
      gone = true
      el.removeEventListener('timeupdate', playedOn)
      hls?.destroy()
    }
  }

  // What the viewer chooses holds for the show's next episodes, on every device.
  const show = item?.SeriesId ?? undefined
  const remember = (change: TrackChoice) => {
    chosen.current = { id: itemId, tracks: { ...(chosen.current.id === itemId && chosen.current.tracks), ...change } }
    return show && saveTrackChoice(show, change).catch(quietly('remembering the tracks'))
  }
  const chooseSubtitle = (index: number) => {
    const before = subtitle
    setSubtitle(index)
    // Not while the next episode's setup is on its way: the menus still show the last one's.
    if (!setup) return
    switchSubtitles(index, undefined, before)
    remember({ subtitle: index < 0 ? 'off' : setup.subtitles[index] })
  }
  // Another audio brings its own forced subtitles, where none or the last audio's forced ones showed.
  const chooseAudio = (choice: string) => {
    if (!setup) return
    const language = (label?: string) => (label ? setup.audioLanguages.get(label) : undefined)
    const remembered = show ? useTrackMemory.getState().shows[show] : undefined
    const change = afterAudioChange({ subtitles: setup.subtitles, shown: subtitle, from: language(audio), to: language(choice), remembered })
    setSubtitle(change.subtitle)
    setAudio(choice)
    switchSubtitles(change.subtitle, choice, subtitle)
    // What shows now is what the next episode starts with, the subtitles that came along included.
    remember(change.remember)
  }

  // Once the player has this title's sources: resume, report, and start.
  useEffect(() => {
    const el = video.current
    // Read through the builder that filled it: the key typed out by hand is a shorter one than
    // core's (no profile at its end), a different cache entry, and the title never started.
    const current = itemId ? qc.getQueryData<BaseItemDto>(itemQuery(itemId).queryKey) : undefined
    if (!setup || !el || !current || !prepared || prepared.id !== itemId) return
    const resumeAt = prepared.startAt
    const first = setup.initial
    const report = createReporter(current, el, resumeAt)
    reporter.current = report
    report.subtitles(setup.subtitleIndexes[subtitleShown.current] ?? -1)
    let gone = false
    finished.current = false
    // hls.js on its way while the title starts, rather than after the player asks for it.
    if (viaHlsJs(first.url)) void loadHls().catch(() => undefined)

    // In a watch party, which goes by the group.
    const following = () => {
      const party = useParty.getState()
      return !!party.groupId && party.queue?.itemId === itemId
    }
    // The address carries where it starts (#t=…); the versions' own addresses don't. hls.js plays
    // from a blob: address: the one the player handed over says which version it is.
    const onLoadStart = () => {
      const address = el.currentSrc.startsWith('blob:') ? attachedSrc.current : unrouted(el.currentSrc.split('#')[0] ?? '')
      const source = sources.current.get(address ?? '') ?? first
      report.use(source)
      setPlaying(source)
    }
    hasPlayed.current = false
    const onPlaying = () => {
      hasPlayed.current = true
      report.playing()
      setReady(true)
    }
    // A party that waits, or is paused, shows its picture before it plays.
    const onLoaded = () => following() && setReady(true)
    // A source that fails before its first frame (a file the browser misjudged, a conversion the
    // server couldn't start): the player's own message and its Try again, not a spinner over them.
    const onFailed = () => setReady(true)
    el.addEventListener('loadstart', onLoadStart)
    el.addEventListener('error', onFailed)
    el.addEventListener('playing', onPlaying)
    el.addEventListener('loadeddata', onLoaded)
    el.addEventListener('pause', report.progress)
    window.addEventListener('pagehide', report.stopOnUnload)
    const timer = setInterval(report.progress, REPORT_EVERY_MS)
    // With subtitles on, the server meanwhile takes the next episode's out of its file, so they show
    // at once there; late enough that this one's own have come first. Without, that read is wasted.
    const prepare =
      current.Type === 'Episode' ? setTimeout(() => subtitlesOn.current && prepareNext(current), PREPARE_NEXT_MS) : undefined

    // Where the browser ignored the start in the source's address.
    const seek = () => {
      if (Math.abs(el.currentTime - resumeAt) > 1) el.currentTime = resumeAt
    }
    if (resumeAt > 0) el.addEventListener('loadedmetadata', seek, { once: true })
    // After a switch of burnt-in subtitles, the new source carries on from the same moment, playing
    // if it played. Its address starts there already where the browser follows it.
    const resumeSwitch = () => {
      const pending = pendingResume.current
      pendingResume.current = undefined
      if (!pending) return
      if (Math.abs(el.currentTime - pending.at) > 1) el.currentTime = pending.at
      if (pending.play && !following()) void el.play().catch(() => undefined)
    }
    el.addEventListener('loadedmetadata', resumeSwitch)
    // Back from the background where it played: on, each time the stream set up again can play in
    // its first seconds (the source is put in place again once after it starts, which stops it
    // without a 'pause'). Paused by the viewer, it stays paused.
    const wakeUp = () => {
      if (Date.now() < wake.current && el.paused && !following()) void el.play().catch(() => undefined)
    }
    const slept = () => {
      wake.current = 0
    }
    el.addEventListener('canplay', wakeUp)
    el.addEventListener('pause', slept)
    // Autoplay can be refused (no gesture on this page): the player's own play button takes over.
    // A play() cut short by the player loading its source is retried once the video can play.
    // In a watch party the group starts it, once everyone is ready: a retry waiting for the video
    // stands down once one has begun.
    const start = () =>
      !following() &&
      el.play().catch((e: DOMException) => {
        if (e.name === 'AbortError') el.addEventListener('canplay', start, { once: true })
        else setReady(true)
      })
    if (!prepared.paused) start()

    // The rest of the menus, once the picture is on its way: their questions don't hold it up.
    const askAll = () => {
      el.removeEventListener('canplay', askAll)
      clearTimeout(askLater)
      setup
        .allVersions()
        .then((versions) => !gone && setAllVersions({ setup, versions }))
        .catch(() => undefined)
    }
    el.addEventListener('canplay', askAll)
    const askLater = setTimeout(askAll, ALL_VERSIONS_MS)

    return () => {
      gone = true
      clearInterval(timer)
      clearTimeout(prepare)
      clearTimeout(askLater)
      el.removeEventListener('canplay', askAll)
      el.removeEventListener('canplay', start)
      // Left waiting, it would move the next episode to this one's resume point.
      el.removeEventListener('loadedmetadata', seek)
      el.removeEventListener('loadedmetadata', resumeSwitch)
      el.removeEventListener('canplay', wakeUp)
      el.removeEventListener('pause', slept)
      el.removeEventListener('loadstart', onLoadStart)
      el.removeEventListener('playing', onPlaying)
      el.removeEventListener('loadeddata', onLoaded)
      el.removeEventListener('error', onFailed)
      el.removeEventListener('pause', report.progress)
      window.removeEventListener('pagehide', report.stopOnUnload)
      const reported = finished.current ? report.finish() : report.stop()
      report.dispose()
      reporter.current = undefined
      reported.then(() => refreshWatchState(qc))
      // A <video> left loading keeps fetching segments, and each fetch restarts a transcode on the
      // server; drop the source so loading stops (the next episode brings its own).
      el.pause()
      el.removeAttribute('src')
      el.load()
    }
  }, [setup, prepared, itemId, qc])

  useEffect(() => {
    reporter.current?.subtitles(setup?.subtitleIndexes[subtitle] ?? -1)
  }, [subtitle, setup])

  // In a watch party, play, pause and seek go through the group; the player keeps in step with it.
  useEffect(() => {
    const el = video.current
    if (!inParty || !el || !setup) return
    return followParty(el)
  }, [inParty, setup])

  // For an admin: I shows how the title reaches this device (direct, repackaged or converted, and why).
  const admin = !!useMe().data?.Policy?.IsAdministrator
  useEffect(() => {
    if (!admin) return
    const onKey = (e: KeyboardEvent) => {
      const typing = e.target instanceof HTMLElement && e.target.closest('input, textarea, [role="menu"]')
      if (e.key.toLowerCase() === 'i' && !e.metaKey && !e.ctrlKey && !e.altKey && !typing) setInfo((shown) => !shown)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [admin])

  // The volume and mute last set on this device, for every title after.
  const hasPlayer = !!prepared
  useEffect(() => {
    const el = video.current
    if (!el) return
    try {
      const saved = JSON.parse(stored(VOLUME_KEY) ?? 'null') as { volume?: number; muted?: boolean } | null
      if (typeof saved?.volume === 'number') el.volume = Math.min(1, Math.max(0, saved.volume))
      if (typeof saved?.muted === 'boolean') el.muted = saved.muted
    } catch {
      // Unreadable: the browser's own volume.
    }
    const save = () => store(VOLUME_KEY, JSON.stringify({ volume: el.volume, muted: el.muted }))
    el.addEventListener('volumechange', save)
    return () => el.removeEventListener('volumechange', save)
  }, [hasPlayer])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // On a TV the remote's Back is playerRemote's: it puts the controls away before it leaves.
      if (e.key === 'Escape' && !document.fullscreenElement && !isTv) leave()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  // A title that can't be loaded (gone since, or the server out of reach) never gets to setup. One
  // that did load keeps playing through a failed refetch (a finished episode refreshes it, so does
  // a reconnect): no alert over the picture for what the stream may well ride out. The player is
  // outside the Shell, so ConnectionNotice isn't shown here; a setup that can't reach the server
  // fails at once and says why (usePlaybackSetup). Offline, a title not yet in the cache (an
  // episode opened from a list, Continue watching, Up next) isn't failed but paused until the
  // network is back: said as such, rather than "Checking the connection" with no way on.
  // Asked again (Retry), it's being prepared, as at first: a failed query keeps its error while it
  // asks, and the same alert left up would look like a Retry that did nothing.
  const titleOffline = !item && itemFetchStatus === 'paused'
  const titleMissing = !item && ((!!itemError && itemFetchStatus !== 'fetching') || titleOffline)
  const problem =
    error ?? (titleOffline ? t.errors.offline : titleMissing ? describeProblem(itemError, t, { server: serverName() }) : undefined)
  // The show's name isolated where it's right to left, as episodeLabel does the episode's.
  const title = item ? [isolated(displayTitle(item)), episodeLabel(item, t)].filter(Boolean).join(' · ') : undefined
  useDocumentTitle(title)
  // The title's hero art (never a banner stretched to the screen); for an episode its show's, as an
  // episode's own still can give away what happens in it.
  const heroArt = useHeroImage(item?.Type === 'Episode' ? (item.SeriesId ?? undefined) : item?.Id)
  const poster = heroArt.data ?? undefined
  const previews = useMemo(
    () => (item && setup ? trickplayPreviews(item, idOf(setup.initial.mediaSource)) : undefined),
    [item, setup],
  )
  useMediaSession(video, prepared?.id, item, poster, next ? () => advance(false) : undefined)

  const shown = prepared?.setup
  const offered = (here ? here.versions : allVersions && allVersions.setup === shown ? allVersions.versions : shown?.versions) ?? []
  useEffect(() => {
    sources.current = new Map(offered.map((v) => [v.src, v.source]))
    offeredNow.current = offered
  })
  // Without hls.js or HLS of its own, the browser plays only the versions that are the file itself.
  const versions = hlsJs || nativeHls ? offered : offered.filter((v) => !v.source.isHls)
  // The menu names each quality in the page's words; the device keeps what it is (QualityId).
  const nameOf = (id: string | undefined) => versions.find((v) => v.qualityId === id)?.quality
  // In a party, the party's quality where the title has it (a smaller file plays as it is).
  const startQuality = (inParty && nameOf(PARTY_QUALITY)) || nameOf(keptQuality()) || versions[0]?.quality
  const nextLabel = next ? (episodeLabel(next, t) ?? next.Name ?? '') : ''

  // In the background a while (the TV's Home button, another app on the phone): the stream ends,
  // reported stopped where it was (the title's setup goes, and its leaving reports it), so the
  // server stops converting and deletes its pieces rather than holding them for hours. Back in
  // front, the title is set up again from there. Not in a watch party: the group goes on.
  useEffect(() => {
    let timer = 0
    let parked = false
    let playedBefore = false
    const onVisibility = () => {
      clearTimeout(timer)
      if (document.hidden) {
        timer = window.setTimeout(() => {
          // Picture in picture is watched, whatever covers the page.
          if (useParty.getState().groupId || !video.current || document.pictureInPictureElement) return
          parked = true
          playedBefore = !video.current.paused
          if (itemNow.current) parkedAt.current = { id: itemNow.current, time: video.current.currentTime }
          video.current.pause()
          setPrepared(undefined)
        }, BACKGROUND_STOP_MS)
      } else if (parked) {
        parked = false
        if (playedBefore) wake.current = Date.now() + WAKE_MS
        setReady(false)
        setAttempt((n) => n + 1)
      }
    }
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [])

  // Left home in the middle of a converted film: its pieces come from the public address by
  // themselves (homeStream.ts), if this connection carries them.
  useEffect(
    () =>
      useAtHome.subscribe((now, before) => {
        const src = attachedSrc.current
        if (before.place === 'home' && now.place !== 'home' && src && viaHlsJs(src)) void goesOn(src).catch(() => undefined)
      }),
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- goesOn reads the latest by refs
    [],
  )

  // Another try after a failure: the title itself where it didn't load, else its setup. Only a new
  // setup brings a 'playing' that ends the spinner, so only that one starts it.
  // The Retry button goes with the alert: the focus moves to the back button, which stays, rather
  // than to nowhere. A try that fails again puts the alert in anew, so it's said again.
  const retry = () => {
    back.current?.focus()
    setError(undefined)
    if (titleMissing) void refetchItem()
    else {
      setReady(false)
      setAttempt((n) => n + 1)
    }
  }

  // The player fills the screen, controls and all, whatever the picture's shape: the picture is
  // letterboxed inside it (a 4:3 episode, a 2.39 film), and clear of an iPhone's notch and home bar.
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black text-foreground"
      style={{ padding: 'env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)' }}
    >
      {shown && prepared && (
        <VideoPlayer
          className="size-full"
          layout="movie"
          variant="plain"
          pageShortcuts
          title={title}
          poster={poster}
          videoRef={video}
          tracks={shown.tracks}
          subtitle={subtitle}
          onSubtitleChange={chooseSubtitle}
          onAudioChange={chooseAudio}
          onQualityChange={(name) => {
            const chosen = versions.find((v) => v.quality === name)
            if (chosen) store(QUALITY_KEY, chosen.qualityId)
          }}
          previews={previews}
          segments={skips}
          onBack={leave}
          onNext={next ? () => advance(false) : undefined}
          seasons={episodeList.seasons}
          // The title whose sources these are: the next episode counts as new once its setup is in.
          currentEpisode={prepared.id}
          onSeasonOpen={episodeList.openSeason}
          onEpisodeSelect={play}
          labels={t.player.controls}
          // In a party the group sets the pace, nudging the speed to stay in step: no menu to fight it.
          speeds={inParty ? false : undefined}
          // A TV shows nothing but the player, and its remote has the volume.
          pictureInPicture={!isTv}
          fullscreen={!isTv}
          subtitleScale={SUBTITLE_SCALE[subtitleSize]}
          startTime={here ? here.at : prepared.startAt}
          attach={attach}
          loading={!setup}
          // Without credits the server knows of, the next episode comes after a countdown.
          onEnded={() => autoplay && next && setUpNext(true)}
          overlay={
            asking ? (
              <StillWatching
                next={nextLabel}
                onContinue={() => {
                  unattended.current = 0
                  setAsking(false)
                  // Asked over the credits or at the end: this one is done.
                  finished.current = true
                  if (next) play(idOf(next))
                }}
                onStop={leave}
              />
            ) : upNext && next ? (
              <UpNext next={nextLabel} onPlay={() => advance(false)} onTimeUp={() => advance(false)} onCancel={() => setUpNext(false)} />
            ) : info && playing ? (
              <PlaybackDetails source={playing} version={offered.find((v) => v.source === playing)} />
            ) : itemId ? (
              <PartyCorner itemId={itemId} video={video} />
            ) : undefined
          }
          versions={versions}
          defaultAudio={shown.defaultAudio}
          defaultQuality={startQuality}
        />
      )}

      {!ready && !problem && <Preparing key={itemId} item={item} poster={poster} source={setup?.initial} admin={admin} />}

      {problem && (
        <div className="absolute inset-0 flex items-center justify-center px-6">
          <Alert tone="destructive" className="max-w-md">
            <AlertIcon />
            <AlertTitle>{titleOffline && !error ? t.connection.offline : t.player.failed}</AlertTitle>
            <AlertDescription>{problem}</AlertDescription>
            <AlertAction>
              <Button variant="secondary" size="sm" onClick={retry}>
                {t.errors.retry}
              </Button>
            </AlertAction>
          </Alert>
        </div>
      )}

      {/* The player has its own back arrow; this one serves until it shows. Last and raised, so
          the message above never covers it: on a phone without a back button it's the way out.
          Clear of the notch and the status bar: placed against the player's edge, which its own
          safe-area padding doesn't move. */}
      {(!ready || problem) && (
        <Button
          ref={back}
          variant="ghost"
          size="icon"
          data-player-back
          aria-label={t.player.back}
          onClick={leave}
          // Where the player's own arrow will be, and as large.
          className={`absolute z-10 text-foreground ${
            isTv
              ? 'top-[25px] left-[35px] size-[70px] [&_svg]:size-[30px]'
              : 'top-[calc(env(safe-area-inset-top)+0.75rem)] left-[calc(env(safe-area-inset-left)+0.75rem)] ml-[max(0px,calc(var(--window-controls,0px)-0.75rem))] md:top-5 md:left-5'
          }`}
        >
          <ArrowLeftIcon />
        </Button>
      )}
    </div>
  )
}

/** When a start that takes its time is spoken of, and when it is said to take longer (ms). */
const WAIT_SAID = [3000, 12_000]

/**
 * Before the first frame: the title, as its logo where it has one, over its art, and a line that
 * keeps moving. Nothing technical is said to whoever just wants to watch, only after a while that it
 * goes on; an admin also reads what the server is doing.
 */
function Preparing({ item, poster, source, admin }: { item?: BaseItemDto; poster?: string; source?: PlaybackSource; admin: boolean }) {
  const t = useT()
  const [waited, setWaited] = useState(0)
  useEffect(() => {
    const timers = WAIT_SAID.map((ms, i) => setTimeout(() => setWaited(i + 1), ms))
    return () => timers.forEach(clearTimeout)
  }, [])
  const episode = item && episodeLabel(item, t)
  return (
    <div className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden bg-black">
      {/* One the server can't send: the black behind it. */}
      <Picture src={poster} className="absolute inset-0 size-full object-cover opacity-45" />
      <div aria-hidden className="absolute inset-0 bg-[radial-gradient(ellipse_70%_70%_at_50%_50%,rgb(0_0_0/0.72),rgb(0_0_0/0.55)_45%,rgb(0_0_0/0.2)_80%,rgb(0_0_0/0.45))]" />
      <div className="player-preparing relative flex w-full max-w-[min(80vw,44rem)] flex-col items-center text-center">
        {item && (
          <TitleLogo
            item={item}
            as="h1"
            imgClassName="max-h-[min(24vh,11rem)] max-w-[min(70vw,28rem)] object-contain"
            fallback={
              <Display as="h1" dir="auto" className="line-clamp-2">
                {displayTitle(item)}
              </Display>
            }
          />
        )}
        {episode && <p className={`mt-5 text-foreground/80 ${isTv ? 'text-24' : 'text-16'}`}>{episode}</p>}
        <span aria-hidden className={`loading-line mt-9 ${isTv ? 'h-1 w-60' : 'h-[3px] w-40'}`} />
        {/* Its line is always there, so nothing moves as it is said. */}
        <p role="status" className={`mt-5 h-[1.5em] text-foreground/70 transition-opacity duration-500 ${waited ? '' : 'opacity-0'} ${isTv ? 'text-20' : 'text-15'}`}>
          {waited ? t.player.waiting[waited - 1] : <span className="sr-only">{t.player.loading}</span>}
        </p>
        {admin && <ServerWork source={source} />}
      </div>
    </div>
  )
}

/** For an admin: what the server does with the title before it plays. */
function ServerWork({ source }: { source?: PlaybackSource }) {
  const t = useT()
  const videoStream = source?.mediaSource.MediaStreams?.find((s) => s.Type === 'Video')
  const converting = source && reencodesVideo(source.transcodeReasons)
  const message = !source
    ? t.player.checkingConnection
    : converting
      ? t.player.convertingVideo
      : // Only repackaged (a container this browser doesn't open) is no conversion to wait for.
        source.transcodeReasons.some((reason) => reason.includes('Audio'))
        ? t.player.convertingAudio
        : t.player.starting
  return (
    <p className={`mt-3 text-foreground/45 ${isTv ? 'text-16' : 'text-13'}`}>
      {message}
      {converting && videoStream?.DisplayTitle && ` · ${videoStream.DisplayTitle} → H.264`}
    </p>
  )
}
