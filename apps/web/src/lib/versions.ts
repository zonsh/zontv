import type { Api } from '@jellyfin/sdk'
import type { BaseItemDto, MediaSourceInfo, MediaStream } from '@jellyfin/sdk/lib/generated-client/models'
import type { VideoTrack, VideoVersion } from '@zonsh/ui'
import type { Messages } from '../i18n'
import { bitrate } from './format'
import { resolveSource, type PlaybackSource, type ResolveOptions } from './playback'
import { canDrawAss, drawAssSubtitles, type FontFile } from './assSubtitles'
import { drawPictureSubtitles } from './pictureSubtitles'
import { prepareSubtitles } from './prepareSubtitles'
import { ASKED_AT_ONCE, audioOptions, bcp47, fewAtATime, idOf, startingAudio, startingTracks, streamIndex, type SubtitleChoice, subtitleChoiceOf, subtitleOptions, signedUrl, reencodesVideo, type TrackChoice, UNLIMITED_BITRATE } from '@zontv/core'
import { QUALITY_KEY, stored } from './deviceStorage'
import { queryClient } from './queryClient'
import { getApi } from './session'
import { nextEpisodeQuery } from './timeline'

/**
 * The resolutions offered beside Auto, up to the file's own, by width or height: a film wider
 * than 16:9 (3840 × 1600) is 2160p all the same, and a "1080p" file is often 1078 lines high,
 * hence the margin. One the file already plays at is Auto or Original, not a choice.
 */
const QUALITIES = [
  { label: '2160p', bitrate: 40_000_000, width: 3840, height: 2160 },
  { label: '1440p', bitrate: 20_000_000, width: 2560, height: 1440 },
  { label: '1080p', bitrate: 10_000_000, width: 1920, height: 1080 },
  { label: '720p', bitrate: 4_000_000, width: 1280, height: 720 },
  { label: '480p', bitrate: 1_500_000, width: 854, height: 480 },
] as const

/**
 * A quality by what it is, not by what the menu calls it: 'auto', 'original', or a resolution
 * ('1080p'). The device keeps this, so the kept quality still matches after a language switch.
 */
export type QualityId = 'auto' | 'original' | (typeof QUALITIES)[number]['label']

/** The menu's order, and every quality there is. */
const QUALITY_ORDER: QualityId[] = ['auto', 'original', ...QUALITIES.map((q) => q.label)]

/** The resolutions a picture is offered at, largest first: those up to its own (see QUALITIES). */
export function qualityRungs(picture: Pick<MediaStream, 'Width' | 'Height'> | undefined): (typeof QUALITIES)[number][] {
  return QUALITIES.filter((q) => q.width <= (picture?.Width ?? 0) * 1.02 || q.height <= (picture?.Height ?? 0) * 1.02)
}

/**
 * The subtitle menu's order, by each track's place in the file (`fileOrder[i]` is the i-th in the
 * menu), from core's options in the file's order; and the track to start with, the file's `start`
 * (-1: off), by its place in the menu.
 */
export function subtitleMenu(options: { order: number }[], start: number): { fileOrder: number[]; subtitle: number } {
  const fileOrder = options.map((_, i) => i).sort((a, b) => options[a]!.order - options[b]!.order)
  return { fileOrder, subtitle: start < 0 ? -1 : fileOrder.indexOf(start) }
}

/**
 * The quality this device keeps. Before ids it kept the menu's word ("Auto", "Original"), spelled
 * the same in English and German, which lowercase to the ids.
 */
export function keptQuality(): QualityId | undefined {
  const kept = stored(QUALITY_KEY)?.toLowerCase()
  return isQualityId(kept) ? kept : undefined
}

function isQualityId(value: string | undefined): value is QualityId {
  return (QUALITY_ORDER as (string | undefined)[]).includes(value)
}

/** What the quality menu calls a quality. */
function qualityName(id: QualityId, t: Messages): string {
  return id === 'auto' ? t.player.auto : id === 'original' ? t.player.original : id
}

export interface PlayerVersion extends VideoVersion {
  src: string
  audio: string
  /** What the quality menu calls it ("Auto", "1080p"). */
  quality: string
  /** What it is, kept on the device: see QualityId. */
  qualityId: QualityId
  source: PlaybackSource
}

export interface PlayerSetup {
  /** What plays first (and, where it's another quality, Auto beside it): the menus start with these. */
  versions: PlayerVersion[]
  /**
   * Every version, those above among them: each audio track at each quality. Asked for once the
   * first one plays, so the questions don't hold up the picture.
   */
  allVersions: () => Promise<PlayerVersion[]>
  defaultAudio: string
  tracks: VideoTrack[]
  /** What each of `tracks` is, in the same order. */
  subtitles: SubtitleChoice[]
  /** Each of `tracks`' stream in the file, in the same order: the server hears which one shows. */
  subtitleIndexes: number[]
  /** The subtitle track to start with, by its place in `tracks` (-1: off). */
  subtitle: number
  /**
   * Which of `tracks` come only burnt into the picture (DVD subtitles): shown, they play in
   * versions of their own (`versionsWith`).
   */
  burned: boolean[]
  /** The track `versions` have burnt in, by its place in `tracks` (-1: none). */
  burning: number
  /**
   * The versions with one of `tracks` burnt in (-1, or a track that comes as a file: none), for
   * the audio the menu calls `audio`: what plays first (Auto, and the quality the device keeps),
   * and, asked for after, every one.
   */
  versionsWith: (track: number, audio: string) => { first: Promise<PlayerVersion[]>; all: () => Promise<PlayerVersion[]> }
  /** Each audio's language, by the versions' `audio`. */
  audioLanguages: Map<string, string>
  /** The Auto version in the default audio: what plays first. */
  initial: PlaybackSource
}

/**
 * <track> reads only WebVTT. The server converts any text subtitle to it on the fly, so ask for
 * Stream.vtt whatever the source format (the delivery URL names the original: .ass, .srt).
 */
function vttUrl(url: URL): string {
  url.pathname = url.pathname.replace(/\/Stream\.\w+$/, '/Stream.vtt')
  return url.href
}

/** The fonts a file carries (an MKV's attachments), which its ASS subtitles are styled in. */
function fontsOf(item: BaseItemDto, source: MediaSourceInfo, api: Pick<Api, 'basePath' | 'accessToken'>): FontFile[] {
  return (source.MediaAttachments ?? [])
    .filter((a) => /font|truetype|opentype|sfnt/i.test(a.MimeType ?? '') || /\.(ttf|otf|ttc|woff2?)$/i.test(a.FileName ?? ''))
    .map((a) => {
      const path = a.DeliveryUrl ?? `/Videos/${item.Id}/${source.Id}/Attachments/${a.Index}`
      // A plain fetch, with no sign-in header of its own: signed, unless the server already did.
      const url = /[?&](api_key|ApiKey)=/i.test(path) ? `${api.basePath}${path}` : signedUrl(api, path)
      return { name: a.FileName ?? `${item.Id}-${a.Index}`, url: new URL(url, location.href).href }
    })
}

/** The next episode's subtitles, prepared while this one plays with its own. */
export function prepareNext(episode: BaseItemDto) {
  queryClient
    .fetchQuery(nextEpisodeQuery(episode))
    .then((next) => next && prepareSubtitles(next))
    .catch(() => undefined)
}

/** What a version streams at: the file's own rate when its picture is copied, else the target. */
export function streamBitrate(source: PlaybackSource): number | undefined {
  if (!reencodesVideo(source.transcodeReasons)) return source.mediaSource.Bitrate ?? undefined
  const params = new URL(source.url, location.href).searchParams
  return Number(params.get('VideoBitrate') ?? 0) + Number(params.get('AudioBitrate') ?? 0) || undefined
}

/**
 * Whether a subtitle stream comes only burnt into the picture: the server delivers it no other way
 * (DVD subtitles). Text and Blu-ray subtitles come as files of their own.
 */
export function burnsIn(stream: Pick<MediaStream, 'DeliveryMethod'>): boolean {
  return stream.DeliveryMethod === 'Encode'
}

/** Whether the player can offer a subtitle stream: as a file of its own, or burnt in. */
function offered(stream: MediaStream): boolean {
  return stream.Type === 'Subtitle' && ((stream.DeliveryMethod === 'External' && !!stream.DeliveryUrl) || burnsIn(stream))
}

/**
 * Everything the player offers for one title: each audio track at Auto, at the original quality
 * where Auto converts only for the connection, and at the lower qualities; with the subtitles the
 * server delivers as WebVTT, as files the player draws itself, or burnt into the picture (DVD
 * subtitles, in versions of their own). Each quality says what it streams at ("24 Mbit/s").
 *
 * Only what plays first is asked for before it starts: the default audio at Auto, or at `quality`
 * where the device keeps another. The rest (a question each, thirty for a film with four audio
 * tracks) waits in `allVersions`, which hands back these same sources, so the one playing stays.
 */
export async function setUpPlayback(
  item: BaseItemDto,
  probe: HTMLVideoElement,
  t: Messages,
  remembered: TrackChoice = {},
  quality?: QualityId,
): Promise<PlayerSetup> {
  // The audio to start with, worked out from the title's own data where it lists its tracks, so the
  // server is asked once for it rather than first for its default and then again.
  const own = item.MediaSources?.[0]
  const early = own?.Id && own.MediaStreams?.length ? startingAudio(own.MediaStreams, own.DefaultAudioStreamIndex ?? undefined, remembered) : undefined
  let initial = await resolveSource(
    item,
    probe,
    early && early.Index !== own?.DefaultAudioStreamIndex ? { audio: { mediaSourceId: idOf(own!), audioStreamIndex: streamIndex(early) } } : {},
  )
  const streams = initial.mediaSource.MediaStreams ?? []
  const audioStreams = streams.filter((s) => s.Type === 'Audio')
  // The menus' words are core's, as on the phone.
  const audioLabels = new Map(audioOptions(audioStreams, t).map((o) => [o.id, o.label]))
  const serverAudioIndex = Number(new URL(initial.url, location.href).searchParams.get('AudioStreamIndex') ?? initial.mediaSource.DefaultAudioStreamIndex)
  const subtitles = streams.filter(offered)
  // The server's own default audio, for whether the start is in another language than it picked.
  const serverDefaultAudioIndex = own?.DefaultAudioStreamIndex ?? initial.mediaSource.DefaultAudioStreamIndex
  // The server's own pick of subtitles, from the title's data: every request names its subtitles
  // (none, -1), which the answer then gives as its default instead (see burnedSubtitle).
  const serverSubtitleIndex = own?.DefaultSubtitleStreamIndex ?? undefined
  const { swap: startAudio } = startingTracks({ streams, subtitles, serverAudioIndex, serverDefaultAudioIndex, remembered })
  if (startAudio && startAudio.Index !== serverAudioIndex) {
    initial = await resolveSource(item, probe, { audio: { mediaSourceId: idOf(initial.mediaSource), audioStreamIndex: streamIndex(startAudio) } })
  }
  // The subtitles by core's rules, with the server's pick for the audio that plays. The audio and
  // the server's default are the ones from before the swap on purpose: the swap is worked out
  // again the same way, and a source asked for another audio may name that one its default.
  const start = startingTracks({ streams, subtitles, serverAudioIndex, serverDefaultAudioIndex, serverSubtitleIndex, remembered })
  const defaultAudioIndex = start.audioIndex ?? serverAudioIndex
  const rungs = qualityRungs(streams.find((s) => s.Type === 'Video'))

  const version = (audio: string, qualityId: QualityId, source: PlaybackSource, detail?: string): PlayerVersion => {
    const rate = streamBitrate(source)
    return {
      audio,
      quality: qualityName(qualityId, t),
      qualityId,
      src: source.url,
      source,
      qualityDetail: [detail, rate && bitrate(rate, t)].filter(Boolean).join(' · '),
    }
  }

  const mediaSourceId = idOf(initial.mediaSource)
  const labelOf = (a: MediaStream | undefined) => (a ? audioLabels.get(streamIndex(a))! : t.player.defaultAudio)
  // Each source asked for once, by audio track, quality and the subtitles burnt in: the full set
  // hands back the ones the start already has, so the version playing is the same one in it.
  const known = new Map<string, Promise<PlaybackSource>>()
  const keyOf = (a: MediaStream | undefined, quality: QualityId, burnIn?: number) => `${a?.Index ?? 'none'}|${quality}|${burnIn ?? 'none'}`
  const ask = (a: MediaStream | undefined, quality: QualityId, burnIn: number | undefined, options: ResolveOptions = {}) => {
    const key = keyOf(a, quality, burnIn)
    let source = known.get(key)
    if (!source) {
      source = resolveSource(item, probe, { audio: a && { mediaSourceId, audioStreamIndex: streamIndex(a) }, burnIn, ...options })
      known.set(key, source)
      // A question that failed is asked again next time, not answered with the same failure.
      source.catch(() => known.get(key) === source && known.delete(key))
    }
    return source
  }
  const firstAudio = audioStreams.find((s) => s.Index === defaultAudioIndex)
  if (firstAudio || !audioStreams.length) known.set(keyOf(firstAudio, 'auto'), Promise.resolve(initial))

  const autoOf = async (a: MediaStream | undefined, burnIn?: number): Promise<PlayerVersion[]> => {
    const auto = await ask(a, 'auto', burnIn)
    if (!reencodesVideo(auto.transcodeReasons)) return [version(labelOf(a), 'auto', auto, t.player.original)]
    // Auto converts; when that's only for the measured connection, the file itself is a choice
    // (never with subtitles burnt in, which convert the picture whatever the connection).
    if (burnIn !== undefined) return [version(labelOf(a), 'auto', auto)]
    const original = await ask(a, 'original', burnIn, { maxBitrate: UNLIMITED_BITRATE })
    return reencodesVideo(original.transcodeReasons)
      ? [version(labelOf(a), 'auto', auto)]
      : [version(labelOf(a), 'auto', auto), version(labelOf(a), 'original', original)]
  }
  const rungOf = async (a: MediaStream | undefined, q: (typeof QUALITIES)[number], burnIn?: number): Promise<PlayerVersion[]> => {
    const source = await ask(a, q.label, burnIn, { maxBitrate: q.bitrate, maxSize: { width: q.width, height: q.height } })
    // A rung the file already fits plays the file itself: that's Auto or Original, not a choice.
    return reencodesVideo(source.transcodeReasons) ? [version(labelOf(a), q.label, source)] : []
  }

  /** What plays first in an audio: Auto, and the quality this device keeps where the title has it. */
  const firstOf = async (a: MediaStream | undefined, burnIn?: number): Promise<PlayerVersion[]> => {
    const auto = await ask(a, 'auto', burnIn)
    const first = version(labelOf(a), 'auto', auto, reencodesVideo(auto.transcodeReasons) ? undefined : t.player.original)
    const rung = rungs.find((q) => q.label === quality)
    const kept =
      quality === 'original' && reencodesVideo(auto.transcodeReasons) && burnIn === undefined
        ? autoOf(a).then((found) => found.filter((v) => v.qualityId === 'original'))
        : rung
          ? rungOf(a, rung, burnIn)
          : Promise.resolve([])
    return [first, ...(await kept.catch(() => []))]
  }
  /** Every version, each audio at each quality, with these subtitles burnt in (or none). */
  const allOf = async (burnIn: number | undefined, playing: PlayerVersion[]) => {
    const jobs: (() => Promise<PlayerVersion[]>)[] = []
    for (const a of audioStreams.length ? audioStreams : [undefined]) jobs.push(() => autoOf(a, burnIn), ...rungs.map((q) => () => rungOf(a, q, burnIn)))
    // A lookup that fails (one rung the server can't make) leaves that choice out, not the whole title.
    const all = (await fewAtATime(jobs, ASKED_AT_ONCE)).flatMap((result) => (result.status === 'fulfilled' ? result.value : []))
    for (const v of playing) if (!all.some((w) => w.src === v.src)) all.push(v)
    // In menu order, whichever audio track first offered a quality.
    return all.sort((a, b) => QUALITY_ORDER.indexOf(a.qualityId) - QUALITY_ORDER.indexOf(b.qualityId))
  }

  const api = getApi()
  // The subtitle menu in core's order, as on the phone: the viewer's own language and the one last
  // chosen in the show first, then the audio's, then the file's order. The tracks, what each is
  // and its stream are put in that order together, and the one to start with is found in it.
  const audioLanguage = bcp47(audioStreams.find((s) => s.Index === defaultAudioIndex)?.Language)
  const options = subtitleOptions(subtitles, t, { audioLanguage, remembered })
  const { fileOrder, subtitle } = subtitleMenu(options, start.subtitle)
  const inMenu = fileOrder.map((i) => subtitles[i]!)
  const kinds = inMenu.map(subtitleChoiceOf)
  const burned = inMenu.map(burnsIn)
  const fonts = fontsOf(item, initial.mediaSource, api)
  const tracks: VideoTrack[] = inMenu.map((s, i) => {
    const label = options[fileOrder[i]!]!.label
    // In the picture itself: nothing to draw.
    if (burned[i]) return { src: '', label, srcLang: bcp47(s.Language), default: i === subtitle, render: drawNothing }
    const url = new URL(`${api.basePath}${s.DeliveryUrl}`, location.href)
    // Text comes as WebVTT for the player to draw; Blu-ray subtitles are pictures it can't, and ASS
    // (anime's) is drawn as it's styled, with the file's own fonts, where the browser can.
    const pictures = s.IsTextSubtitleStream === false
    const styled = canDrawAss && /^(ass|ssa)$/i.test(s.Codec ?? '')
    return {
      src: pictures || styled ? url.href : vttUrl(url),
      label,
      srcLang: bcp47(s.Language),
      default: i === subtitle,
      render: pictures
        ? drawPictureSubtitles(url.href, t.player.preparingSubtitles, t.player.subtitlesFailed, () => prepareNext(item))
        : styled
          ? drawAssSubtitles(url.href, fonts, t.player.preparingSubtitles, t.player.subtitlesFailed)
          : undefined,
    }
  })

  // DVD subtitles to start with start burnt in, rather than playing first without them.
  const burning = subtitle >= 0 && burned[subtitle] ? subtitle : -1
  const burnOf = (track: number) => (track >= 0 && burned[track] ? (inMenu[track]!.Index ?? undefined) : undefined)
  if (burning >= 0) initial = await ask(firstAudio, 'auto', burnOf(burning))
  const versions = await firstOf(firstAudio, burnOf(burning))

  const versionsWith = (track: number, audio: string) => {
    const a = audioStreams.find((s) => labelOf(s) === audio) ?? firstAudio
    const first = firstOf(a, burnOf(track))
    return { first, all: async () => allOf(burnOf(track), await first) }
  }

  const defaultAudio = audioStreams.length ? (audioLabels.get(defaultAudioIndex) ?? versions[0]?.audio ?? t.player.defaultAudio) : t.player.defaultAudio
  const audioLanguages = new Map(audioStreams.map((s) => [audioLabels.get(streamIndex(s))!, bcp47(s.Language)]))
  return {
    versions,
    allVersions: () => {
      // The DVD subtitles in the audio playing, asked for ahead: choosing them then waits only for
      // the picture (the question starts nothing on the server; the stream it names does).
      burned.forEach((b, track) => b && track !== burning && void ask(firstAudio, 'auto', burnOf(track)).catch(() => undefined))
      return allOf(burnOf(burning), versions)
    },
    defaultAudio,
    tracks,
    subtitles: kinds,
    subtitleIndexes: inMenu.map((s) => s.Index ?? -1),
    subtitle,
    burned,
    burning,
    versionsWith,
    audioLanguages,
    initial,
  }
}

/** Subtitles burnt into the picture: the video shows them, the player draws nothing. */
function drawNothing() {
  return () => undefined
}
