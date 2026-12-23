import type { Api } from '@jellyfin/sdk'
import type { DeviceProfile, MediaSourceInfo, MediaStream, PlaybackInfoDto, PlaybackProgressInfo, SubtitleProfile, UserDto } from '@jellyfin/sdk/lib/generated-client/models'
import { DlnaProfileType, EncodingContext, MediaStreamProtocol, PlayMethod, SubtitleDeliveryMethod } from '@jellyfin/sdk/lib/generated-client/models'
import { getMediaInfoApi } from '@jellyfin/sdk/lib/utils/api/media-info-api'
import { signedUrl } from './imageUrls'
import type { TrackChoice } from './trackChoice'
import { startingTracks } from './trackPolicy'
import { STREAM_AUDIO_CHANNELS } from './tracks'

/**
 * How a title reaches a player that plays files itself (libVLC in the phone and tablet app): the
 * file as it is wherever the connection and the account's limit allow, else a conversion the
 * server makes. The server decides from what the player says it plays (the device profile) and
 * the bitrate it's asked for; without a profile it approves the file at any bitrate, a 46 Mbit/s
 * remux for an account limited to 8 (measured 2026-12).
 */

/** Asking for more than this means: the file, whatever its bitrate. */
export const UNLIMITED_BITRATE = 1_000_000_000
/** Converting the picture gains nothing above this: 1080p H.264 looks clean at 20 Mbit/s. */
export const VIDEO_TRANSCODE_MAX = 20_000_000
/** Of what the connection measured, what a stream may use: streams are bursty, and others share the line. */
const HEADROOM = 0.7
const MIN_BITRATE = 1_500_000
/** The most any client asks for: the web's device profile too, so both stop at the same rate. */
export const MAX_BITRATE = 120_000_000

/** A measured throughput as the bitrate to ask for: with headroom, never below a watchable floor. */
export function usableBitrate(bitsPerSecond: number): number {
  return Math.round(Math.min(MAX_BITRATE, Math.max(MIN_BITRATE, bitsPerSecond * HEADROOM)))
}

/**
 * Probe sizes, smallest first, 3 MB in all, after a round trip with next to nothing in it: how long
 * the server takes to begin answering (half a second through a tunnel to a busy one) says nothing
 * of the line, and is taken off each probe. Counted in, it held every connection for one of
 * 5 Mbit/s at most, and films were converted that would have fitted six times over. A probe whose
 * bytes alone take this long is trusted; on a fast link the next, larger one says more.
 */
const EMPTY_PROBE = 1_000
const PROBES = [500_000, 2_500_000]
const TRUSTED_MS = 400
/**
 * A probe that takes longer gives up, and the measuring with it: on a half-open tunnel or a
 * stalled server it would otherwise wait for ever, and playback with it. The callers fall back.
 */
const PROBE_TIMEOUT_MS = 8_000

/** Throughput to the server in bits per second, from Jellyfin's own test endpoint (3 MB at most). */
export async function measureBitrate(api: Api, now: () => number = Date.now): Promise<number> {
  const media = getMediaInfoApi(api)
  const probe = async (size: number) => {
    const t0 = now()
    await media.getBitrateTestBytes({ size }, { responseType: 'arraybuffer', timeout: PROBE_TIMEOUT_MS })
    return Math.max(1, now() - t0)
  }
  // Twice, the quicker one counts: the first may open the connection as well.
  const wait = Math.min(await probe(EMPTY_PROBE), await probe(EMPTY_PROBE))
  let bps = MAX_BITRATE
  let previous: { size: number; ms: number } | undefined
  for (const size of PROBES) {
    const ms = await probe(size)
    // The bytes' own time; at least a tenth of the whole, should the wait have been longer than usual.
    const bytesMs = Math.max(ms - wait, ms / 10)
    bps = (size * 8 * 1000) / bytesMs
    if (bytesMs >= TRUSTED_MS) break
    // Both quick: the extra bytes over the extra time says it too, whatever the wait was.
    if (previous && ms > previous.ms) bps = Math.max(bps, ((size - previous.size) * 8 * 1000) / (ms - previous.ms))
    previous = { size, ms }
  }
  return bps
}

/** A measured bitrate holds this long, per server: measuring costs test bytes and a moment before playback. */
export const BITRATE_FRESH_MS = 15 * 60_000

/** The last measure, as a client keeps it. */
export interface MeasuredBitrate {
  /** The server's address it was measured to. */
  server: string
  bps: number
  /** When, in epoch milliseconds. */
  at: number
}

/**
 * The connection's bitrate to `server`, measured at most every BITRATE_FRESH_MS. Each platform
 * keeps the last measure its own way (`read`, `write`): the web in localStorage, so every tab
 * shares it, the app in memory. A failed `measure` rejects and keeps nothing.
 */
export async function cachedBitrate({
  server,
  read,
  write,
  measure,
  now = Date.now,
}: {
  server: string
  read: () => MeasuredBitrate | undefined
  write: (measured: MeasuredBitrate) => void
  measure: () => Promise<number>
  now?: () => number
}): Promise<number> {
  const kept = read()
  if (kept && kept.server === server && now() - kept.at < BITRATE_FRESH_MS) return kept.bps
  const bps = await measure()
  write({ server, bps, at: now() })
  return bps
}

/** The account's own limit away from home, as the server's admin set it (0 or none: no limit). */
export function accountBitrateCap(user: Pick<UserDto, 'Policy'> | undefined): number | undefined {
  const limit = user?.Policy?.RemoteClientBitrateLimit
  return limit && limit > 0 ? limit : undefined
}

/**
 * The account's limit for a play's start, in both clients: `askMe` asks for the profile (askNow,
 * so offline it's the cached one). Failing, none known, and the play goes on with the connection's
 * own measure rather than not starting.
 */
export async function accountLimit(askMe: () => Promise<Pick<UserDto, 'Policy'>>): Promise<number | undefined> {
  try {
    return accountBitrateCap(await askMe())
  } catch {
    return undefined
  }
}

/**
 * When measuring fails (a blip, a proxy error): a middle bitrate, never kept, so the next play
 * measures again. The most would offer a remux as the file over a slow tunnel, and it would never
 * stop buffering; this converts a remux, but plays.
 */
export const UNMEASURED_BITRATE = 8_000_000

/**
 * The bitrate to ask the server for: what the connection carries (`failed`: it couldn't be
 * measured, so UNMEASURED_BITRATE; none: not measured at all, so any), and no more than the
 * account may use away from home. Through the tunnel every connection counts as away, home too,
 * so the account's limit always applies (until a client finds the server at home on its own).
 */
export function streamingBitrate({ estimate, accountCap }: { estimate?: number | 'failed'; accountCap?: number }): number {
  const carried = estimate === 'failed' ? UNMEASURED_BITRATE : (estimate ?? UNLIMITED_BITRATE)
  return Math.min(carried, accountCap || UNLIMITED_BITRATE)
}

const VIDEO_CODECS = 'hevc,h264,av1,vp9,vp8,mpeg2video,mpeg4,vc1'
const AUDIO_CODECS = 'aac,ac3,eac3,dts,truehd,opus,flac,mp3,vorbis,pcm_s16le,pcm_s24le,alac'
/** Every subtitle format libVLC draws itself, styling and pictures included. */
const EMBEDDED_SUBTITLES = ['ass', 'ssa', 'pgssub', 'pgs', 'dvdsub', 'vobsub', 'dvbsub', 'subrip', 'srt', 'vtt', 'webvtt', 'mov_text']
/** Text it can load beside a converted stream. */
const EXTERNAL_SUBTITLES = ['ass', 'ssa', 'subrip', 'srt', 'vtt', 'webvtt']

/**
 * What libVLC plays: every container, codec and subtitle format the library has, so the file
 * plays as it is up to `maxBitrate`; above it, an HLS conversion in MPEG-TS, H.264 or HEVC with
 * AAC, at most 5.1.
 */
export function libVlcDeviceProfile(maxBitrate: number): DeviceProfile {
  const subtitles: SubtitleProfile[] = [
    ...EMBEDDED_SUBTITLES.map((Format) => ({ Format, Method: SubtitleDeliveryMethod.Embed })),
    ...EXTERNAL_SUBTITLES.map((Format) => ({ Format, Method: SubtitleDeliveryMethod.External })),
  ]
  return {
    Name: 'ZonTV libVLC',
    MaxStreamingBitrate: maxBitrate,
    MaxStaticBitrate: maxBitrate,
    MusicStreamingTranscodingBitrate: 384_000,
    DirectPlayProfiles: [
      { Container: 'mkv,webm,mp4,m4v,mov,avi,ts,m2ts,mpegts,ogg,wmv,asf,flv', Type: DlnaProfileType.Video, VideoCodec: VIDEO_CODECS, AudioCodec: AUDIO_CODECS },
      { Container: 'mp3,flac,m4a,mp4,ogg,opus,wav,aac', Type: DlnaProfileType.Audio },
    ],
    TranscodingProfiles: [
      {
        Container: 'ts',
        Type: DlnaProfileType.Video,
        Protocol: MediaStreamProtocol.Hls,
        VideoCodec: 'h264,hevc',
        AudioCodec: 'aac',
        Context: EncodingContext.Streaming,
        MaxAudioChannels: String(STREAM_AUDIO_CHANNELS),
        MinSegments: 1,
        BreakOnNonKeyFrames: true,
      },
      { Container: 'mp3', Type: DlnaProfileType.Audio, AudioCodec: 'mp3', Protocol: MediaStreamProtocol.Http, Context: EncodingContext.Streaming, MaxAudioChannels: '2' },
    ],
    ContainerProfiles: [],
    CodecProfiles: [],
    SubtitleProfiles: subtitles,
  }
}

export interface PlaybackRequest {
  userId: string
  maxBitrate: number
  /** False: the converted stream only (direct play failed, or the viewer asked for it). */
  allowFile?: boolean
  mediaSourceId?: string
  audioStreamIndex?: number
  subtitleStreamIndex?: number
}

/** The PlaybackInfo question for a player that plays what `profile` says, conversion allowed. */
export function playbackInfo(
  profile: DeviceProfile,
  { userId, maxBitrate, allowFile = true, mediaSourceId, audioStreamIndex, subtitleStreamIndex }: PlaybackRequest,
): PlaybackInfoDto {
  return {
    UserId: userId,
    DeviceProfile: profile,
    MaxStreamingBitrate: maxBitrate,
    EnableDirectPlay: allowFile,
    EnableDirectStream: allowFile,
    EnableTranscoding: true,
    AllowVideoStreamCopy: true,
    AllowAudioStreamCopy: true,
    AutoOpenLiveStream: true,
    MediaSourceId: mediaSourceId,
    AudioStreamIndex: audioStreamIndex,
    SubtitleStreamIndex: subtitleStreamIndex,
  }
}

/** The PlaybackInfo question for libVLC: its profile, the bitrate, conversion allowed. */
export function libVlcPlaybackInfo(request: PlaybackRequest): PlaybackInfoDto {
  return playbackInfo(libVlcDeviceProfile(request.maxBitrate), request)
}

/**
 * libVLC numbers a file's tracks its own way. Both it and Jellyfin list a kind's tracks in the
 * file's order, so the n-th audio track Jellyfin knows is libVLC's n-th (after its "Disable").
 * A conversion carries only the audio the server chose, and no subtitles inside.
 */
export function engineTrackId(streams: MediaStream[], index: number, engine: { id: number }[]): number | undefined {
  const at = streams.findIndex((s) => s.Index === index)
  const real = engine.filter((t) => t.id >= 0)
  return at >= 0 ? real[at]?.id : undefined
}

/** What libVLC starts a title with, from the server's first answer (libVlcStart). */
export interface LibVlcStart {
  /** The file's own audio streams, for the player engine's track ids and the menu. */
  audioStreams: MediaStream[]
  /** The subtitles offered: the file's own, then text files kept beside it (sidecars), which libVLC loads too. */
  subtitleStreams: MediaStream[]
  /** The stream indexes to start with (-1: no subtitles). */
  startAudio: number | undefined
  startSubtitle: number
  /** The tracks to ask the server for again, where its conversion carries others than these. */
  reask?: { audioStreamIndex: number | undefined; subtitleStreamIndex: number | undefined }
}

/** The text formats a subtitle file can be fetched in for libVLC, styling kept (ASS as ASS). */
const SUBTITLE_FILE_FORMATS: Record<string, string> = { ass: 'ass', ssa: 'ass', subrip: 'srt', srt: 'srt', vtt: 'vtt', webvtt: 'vtt', mov_text: 'srt' }

/** The format a subtitle stream is fetched in as a file of its own, where it's text (pictures aren't). */
export function subtitleFileFormat(stream: Pick<MediaStream, 'Codec'>): string | undefined {
  return SUBTITLE_FILE_FORMATS[(stream.Codec ?? '').toLowerCase()]
}

/**
 * The tracks libVLC starts with, and whether the server's answer must be asked for again. The
 * subtitles are the file's own and the text files kept beside it, which libVLC loads as extra
 * tracks (subtitleSlaves). startingTracks picks by the remembered choice and the server's
 * defaults; `audio` and `subtitle`, stream indexes the viewer just chose, win over both.
 * startingTracks gives the subtitle by its place in the menu, turned here into the stream's index.
 * A conversion carries one audio track and only the subtitles the server puts in, so it's asked
 * for again unless it starts with the server's own audio and no subtitles; the file as it is
 * carries every track.
 */
export function libVlcStart({
  streams,
  delivery,
  defaultAudioIndex,
  defaultSubtitleIndex,
  remembered,
  audio,
  subtitle,
}: {
  streams: MediaStream[]
  delivery: Pick<Delivery, 'kind'>
  defaultAudioIndex: number | null | undefined
  defaultSubtitleIndex: number | null | undefined
  remembered: TrackChoice
  audio?: number
  subtitle?: number
}): LibVlcStart {
  const audioStreams = streams.filter((s) => s.Type === 'Audio' && !s.IsExternal)
  const inside = streams.filter((s) => s.Type === 'Subtitle' && !s.IsExternal)
  // A picture file beside the video (rare) can't be fetched as text: left out, as before.
  const beside = streams.filter((s) => s.Type === 'Subtitle' && s.IsExternal && subtitleFileFormat(s))
  const subtitleStreams = [...inside, ...beside]
  const start = startingTracks({ streams, subtitles: subtitleStreams, serverAudioIndex: defaultAudioIndex, serverSubtitleIndex: defaultSubtitleIndex, remembered })
  const startAudio = audio ?? start.audioIndex
  const startSubtitle = subtitle ?? (start.subtitle >= 0 ? (subtitleStreams[start.subtitle]?.Index ?? -1) : -1)
  const reask =
    delivery.kind === 'converted' && (startAudio !== (defaultAudioIndex ?? undefined) || startSubtitle >= 0)
      ? { audioStreamIndex: startAudio, subtitleStreamIndex: startSubtitle >= 0 ? startSubtitle : undefined }
      : undefined
  return { audioStreams, subtitleStreams, startAudio, startSubtitle, ...(reask && { reask }) }
}

/** A subtitle file libVLC loads beside the video, as an extra track. */
export interface SubtitleSlave {
  /** The stream it is. */
  index: number
  url: string
  selected: boolean
}

/**
 * The subtitle files libVLC loads beside the video, and the order its subtitle tracks then come
 * in. Playing the file, every text file kept beside it, after the file's own tracks: the viewer
 * switches among them all as among the file's. A conversion carries no subtitles inside, and
 * draws picture ones into the picture; the text one chosen comes as a file of its own.
 */
export function subtitleSlaves({
  delivery,
  subtitleStreams,
  subtitle,
  url,
}: {
  delivery: Pick<Delivery, 'kind'>
  subtitleStreams: MediaStream[]
  /** The stream chosen (-1: none). */
  subtitle: number
  /** A stream's file, in its format. */
  url: (stream: MediaStream, format: string) => string
}): { slaves: SubtitleSlave[]; engineOrder: MediaStream[] } {
  const slave = (s: MediaStream): SubtitleSlave => ({ index: s.Index ?? -1, url: url(s, subtitleFileFormat(s)!), selected: s.Index === subtitle })
  if (delivery.kind === 'file') {
    const beside = subtitleStreams.filter((s) => s.IsExternal)
    return { slaves: beside.map(slave), engineOrder: [...subtitleStreams.filter((s) => !s.IsExternal), ...beside] }
  }
  const chosen = subtitleStreams.find((s) => s.Index === subtitle && subtitleFileFormat(s))
  return { slaves: chosen ? [slave(chosen)] : [], engineOrder: chosen ? [chosen] : [] }
}

/** A subtitle stream as a file of its own, in `format`: the server takes it out of the video or reads the file beside it. */
export function subtitleFileUrl(context: Pick<DeliveryContext, 'serverUrl' | 'itemId' | 'accessToken'>, mediaSourceId: string, stream: MediaStream, format: string): string {
  const path = `/Videos/${context.itemId}/${mediaSourceId}/Subtitles/${stream.Index}/0/Stream.${format}`
  return `${context.serverUrl}${path}?ApiKey=${encodeURIComponent(context.accessToken)}`
}

export type Delivery =
  /** The file itself, read from the start or wherever the player seeks. */
  | { kind: 'file'; url: string; method: typeof PlayMethod.DirectPlay | typeof PlayMethod.DirectStream }
  /** The server's conversion, for the connection or the account's limit. */
  | { kind: 'converted'; url: string; method: typeof PlayMethod.Transcode; reasons: string[] }
  /** Neither: nothing this player can be given. */
  | { kind: 'none' }

export interface DeliveryContext {
  /** The server's address, as the API has it (`api.basePath`). */
  serverUrl: string
  itemId: string
  playSessionId: string
  deviceId: string
  accessToken: string
}

/** Why the server converts, from its URL: `VideoCodecNotSupported`, `ContainerBitrateExceedsLimit`. */
export function transcodeReasons(source: Pick<MediaSourceInfo, 'TranscodingUrl'>): string[] {
  const match = /[?&]TranscodeReasons=([^&]*)/.exec(source.TranscodingUrl ?? '')
  return match?.[1] ? decodeURIComponent(match[1]).split(',') : []
}

/**
 * Reasons that only repackage the file: another container, converted audio, or direct play turned
 * down (to pick an audio track); the picture is copied as is.
 */
export const REMUX_REASONS: ReadonlySet<string> = new Set(['ContainerNotSupported', 'SecondaryAudioNotSupported', 'DirectPlayError'])

/** True when the picture itself is re-encoded, not just the audio converted or the file remuxed. */
export function reencodesVideo(reasons: string[]): boolean {
  return reasons.some((r) => !r.startsWith('Audio') && !REMUX_REASONS.has(r))
}

/**
 * The file itself, as it is: read from the start or wherever the player seeks, signed for a
 * player that sends no header of its own. Its ETag, where the server gave one, names this
 * version of the file, so a cache never serves one it replaced. `extension` names the container
 * in the path, which libVLC reads; the web leaves it out, so the server types the answer from the
 * file itself, as browsers have always been given it.
 */
export function fileUrl(
  source: Pick<MediaSourceInfo, 'Id' | 'Container' | 'ETag'>,
  { serverUrl, itemId, playSessionId, deviceId, accessToken }: DeliveryContext,
  { extension = true }: { extension?: boolean } = {},
): string {
  const container = source.Container?.split(',')[0] || 'mkv'
  return signedUrl({ basePath: serverUrl, accessToken }, `/Videos/${itemId}/stream${extension ? `.${container}` : ''}`, {
    static: 'true',
    mediaSourceId: source.Id ?? '',
    playSessionId,
    deviceId,
    tag: source.ETag ?? undefined,
  })
}

/**
 * How the player gets the title, from the server's answer: the file where the server allows it
 * (SupportsDirectPlay; or SupportsDirectStream with no conversion offered), else the conversion
 * (TranscodingUrl). The server's ErrorCode says nothing useful here: it stays empty even when
 * nothing plays, so "no file and no conversion" is the failure.
 */
export function chooseDelivery(source: MediaSourceInfo, context: DeliveryContext): Delivery {
  const { serverUrl } = context
  const file = (method: typeof PlayMethod.DirectPlay | typeof PlayMethod.DirectStream): Delivery => ({ kind: 'file', url: fileUrl(source, context), method })
  if (source.SupportsDirectPlay) return file(PlayMethod.DirectPlay)
  if (source.SupportsDirectStream && !source.TranscodingUrl) return file(PlayMethod.DirectStream)
  if (source.TranscodingUrl) {
    const url = /^https?:\/\//i.test(source.TranscodingUrl) ? source.TranscodingUrl : `${serverUrl}${source.TranscodingUrl}`
    return { kind: 'converted', url, method: PlayMethod.Transcode, reasons: transcodeReasons(source) }
  }
  return { kind: 'none' }
}

/** Where playback stands, for the server's start, progress and stop reports. */
export interface PlaybackState {
  itemId: string
  mediaSourceId: string
  playSessionId: string
  method: PlayMethod
  /** The audio stream playing, by its index in the file. */
  audio?: number
  /** The subtitle stream showing (-1: none). */
  subtitle: number
  positionTicks: number
  paused: boolean
}

/**
 * How often a client reports progress while something plays: often enough that "Continue
 * watching" picks up close to where it stopped after a crash, rare enough to cost the server
 * nothing.
 */
export const REPORT_EVERY_MS = 10_000

/**
 * How old a cached title may be for playback to start (and resume) from it: fresh enough that the
 * position is the one just saved, without asking the server again on every play.
 */
export const FRESH_ITEM_MS = 5_000

/**
 * The report the server takes at the start, during and at the end of playback, the same from
 * every client: "Continue watching" and the dashboard read it (which tracks, where, paused).
 */
export function playbackReport({ itemId, mediaSourceId, playSessionId, method, audio, subtitle, positionTicks, paused }: PlaybackState): PlaybackProgressInfo {
  return {
    ItemId: itemId,
    MediaSourceId: mediaSourceId,
    PlaySessionId: playSessionId,
    PlayMethod: method,
    AudioStreamIndex: audio,
    SubtitleStreamIndex: subtitle,
    PositionTicks: positionTicks,
    IsPaused: paused,
    CanSeek: true,
  }
}
