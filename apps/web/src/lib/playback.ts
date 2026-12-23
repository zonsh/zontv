import type { BaseItemDto, MediaSourceInfo } from '@jellyfin/sdk/lib/generated-client/models'
import { PlayMethod } from '@jellyfin/sdk/lib/generated-client/models'
import { getMediaInfoApi } from '@jellyfin/sdk/lib/utils/api/media-info-api'
import { getSessionApi } from '@jellyfin/sdk/lib/utils/api/session-api'
import { viaHome } from './atHome'
import { maxStreamingBitrate } from './bandwidth'
import { buildDeviceProfile } from './deviceProfile'
import { jellyfin, getApi, userId } from './session'
import { TICKS_PER_SECOND } from './format'
import { quietly } from './errors'
import { fileUrl, idOf, playbackReport, reencodesVideo, transcodeReasons, VIDEO_TRANSCODE_MAX } from '@zontv/core'

export interface PlaybackSource {
  url: string
  isHls: boolean
  method: PlayMethod
  mediaSource: MediaSourceInfo
  playSessionId: string
  /** Why the server converts the file, e.g. VideoCodecNotSupported. Empty when it plays as is. */
  transcodeReasons: string[]
}

export interface ResolveOptions {
  /** A specific audio track of a media source; otherwise the server's default for the user. */
  audio?: { mediaSourceId: string; audioStreamIndex: number }
  /** A fixed bitrate (a quality choice); otherwise measured from the connection. */
  maxBitrate?: number
  /** The largest frame for a converted video, so a "720p" choice really is 720p. */
  maxSize?: { width: number; height: number }
  /**
   * A subtitle stream to burn into the picture: DVD subtitles, which come only that way (the
   * server can't hand them over as a file of their own). Otherwise none is.
   */
  burnIn?: number
}

/**
 * The subtitle stream a converted stream has burnt into its picture, by its address (none:
 * undefined). The server burns in its own default subtitles where a request names none and they
 * can't come as a file (a DVD's), so every request names one, -1 for none.
 */
export function burnedSubtitle(source: Pick<MediaSourceInfo, 'TranscodingUrl'>): number | undefined {
  if (!source.TranscodingUrl) return undefined
  const params = new URL(source.TranscodingUrl, 'http://server').searchParams
  const index = Number(params.get('SubtitleStreamIndex') ?? -1)
  return params.get('SubtitleMethod') === 'Encode' && index >= 0 ? index : undefined
}

/**
 * Whether the browser, opening the file itself, plays this audio track. It can't be told which
 * track to play (only Safari has audioTracks), so it takes the file's first default track, or its
 * first; only when that is the wanted one, and both readings agree, can the file play as is.
 */
export function playsAudioAsIs(source: MediaSourceInfo, audioStreamIndex: number): boolean {
  const audio = (source.MediaStreams ?? []).filter((s) => s.Type === 'Audio' && !s.IsExternal)
  if (audio.length <= 1) return true
  const first = audio[0]
  return !!first && first.Index === audioStreamIndex && (!!first.IsDefault || !audio.some((s) => s.IsDefault))
}

interface Asked {
  maxBitrate: number
  audio?: { mediaSourceId: string; audioStreamIndex: number }
  directPlay: boolean
  burnIn?: number
}

async function playbackInfo(item: BaseItemDto, video: HTMLVideoElement, { maxBitrate, audio, directPlay, burnIn }: Asked) {
  const ask = async (mediaSourceId: string | undefined) => {
    const question = {
      itemId: idOf(item),
      playbackInfoDto: {
        UserId: userId(),
        DeviceProfile: buildDeviceProfile(video),
        MaxStreamingBitrate: maxBitrate,
        // The server applies a stream choice only to the media source it names.
        MediaSourceId: mediaSourceId,
        AudioStreamIndex: audio?.audioStreamIndex,
        // The subtitles to burn in, or none (-1): not the server's default (see burnedSubtitle).
        SubtitleStreamIndex: burnIn ?? -1,
        EnableDirectPlay: directPlay,
        AutoOpenLiveStream: true,
      },
    }
    const { data } = await viaHome((api) => getMediaInfoApi(api).getPostedPlaybackInfo(question))
    const source = data.MediaSources?.[0]
    if (!source?.Id || !data.PlaySessionId) throw new Error(data.ErrorCode ?? 'No playable media source')
    return { source, playSessionId: data.PlaySessionId }
  }
  const named = audio?.mediaSourceId ?? item.MediaSources?.[0]?.Id ?? undefined
  const answer = await ask(named)
  // Not named (the title's data listed no source), the subtitles asked for didn't count: once more, naming it.
  if (!named && burnedSubtitle(answer.source) !== burnIn) return ask(idOf(answer.source))
  return answer
}

/**
 * Ask the server how this browser should play the item. The device profile describes what
 * the browser can decode and the bitrate what the connection can carry, so the server only
 * transcodes when it has to.
 */
export async function resolveSource(item: BaseItemDto, video: HTMLVideoElement, options: ResolveOptions = {}): Promise<PlaybackSource> {
  const api = getApi()
  const { maxSize, burnIn } = options
  let { audio } = options
  // Subtitles burnt in convert the picture whatever the connection: capped at once, as a conversion
  // is below, rather than first asked for at the full rate the server can't keep to.
  const measured = options.maxBitrate ?? (await maxStreamingBitrate())
  const maxBitrate = options.maxBitrate === undefined && burnIn !== undefined ? Math.min(measured, VIDEO_TRANSCODE_MAX) : measured
  // A track the file wouldn't play as is: asked for as a remux at once, rather than after the
  // server first offers the file (the title's own data already lists its tracks).
  const own = audio && item.MediaSources?.find((s) => s.Id === audio!.mediaSourceId)
  let directPlay = !(audio && own?.MediaStreams && !playsAudioAsIs(own, audio.audioStreamIndex))
  let { source, playSessionId } = await playbackInfo(item, video, { maxBitrate, audio, directPlay, burnIn })

  // The file as is would play another audio track than the one chosen (or the user's preferred
  // language); the server remuxes it instead, the picture untouched, with only that track.
  const wanted = audio?.audioStreamIndex ?? source.DefaultAudioStreamIndex
  if (!source.TranscodingUrl && wanted != null && !playsAudioAsIs(source, wanted)) {
    audio = { mediaSourceId: idOf(source), audioStreamIndex: wanted }
    directPlay = false
    ;({ source, playSessionId } = await playbackInfo(item, video, { maxBitrate, audio, directPlay, burnIn }))
  }
  let reasons = transcodeReasons(source)

  if (!options.maxBitrate && reencodesVideo(reasons) && maxBitrate > VIDEO_TRANSCODE_MAX) {
    ;({ source, playSessionId } = await playbackInfo(item, video, { maxBitrate: VIDEO_TRANSCODE_MAX, audio, directPlay, burnIn }))
    reasons = transcodeReasons(source)
  }

  if (source.TranscodingUrl) {
    const { url } = transcodeAddress(source.TranscodingUrl, api.basePath, reasons, maxSize)
    return {
      url,
      isHls: source.TranscodingSubProtocol === 'hls' || source.TranscodingUrl.includes('.m3u8'),
      method: reencodesVideo(reasons) ? PlayMethod.Transcode : PlayMethod.DirectStream,
      mediaSource: source,
      playSessionId,
      transcodeReasons: reasons,
    }
  }

  // The file's address is core's, as the app's; the browser's without the container in its path.
  const context = { serverUrl: api.basePath, itemId: idOf(item), playSessionId, deviceId: jellyfin.deviceInfo.id, accessToken: api.accessToken }
  return {
    url: fileUrl(source, context, { extension: false }),
    isHls: false,
    method: PlayMethod.DirectPlay,
    mediaSource: source,
    playSessionId,
    transcodeReasons: [],
  }
}

/**
 * The address the browser plays a converted (or remuxed) stream from: the server's, with the frame
 * size asked for, its own playlist rather than the master, and the segments this player needs.
 * `ts`: the segments are MPEG-TS (an H.264 transcode), otherwise fMP4.
 */
export function transcodeAddress(
  transcodingUrl: string,
  basePath: string,
  reasons: string[],
  maxSize?: { width: number; height: number },
): { url: string; ts: boolean } {
  const url = new URL(`${basePath}${transcodingUrl}`, location.href)
  if (maxSize) {
    url.searchParams.set('maxWidth', String(maxSize.width))
    url.searchParams.set('maxHeight', String(maxSize.height))
  }
  // The server's master playlist offers an HDR picture copied as is together with an SDR H.264
  // conversion of it, in one play session and so into one folder: a browser that picks or
  // switches to the conversion gets segments of both, and its decoder gives up. The stream's own
  // playlist is only the version the server chose.
  url.pathname = url.pathname.replace(/\/master\.m3u8$/i, '/main.m3u8')
  // A transcode that restarts (a seek, a resume) in fMP4 segments starts at the file's keyframe
  // before the place asked for, and the player puts that keyframe at the place: its clock then
  // runs up to a keyframe gap (4 s in a Blu-ray rip) ahead of the file's, and subtitles, timed by
  // the file, show that much early. In MPEG-TS the server starts exactly there. TS carries H.264,
  // which the server encodes to, the first codec asked for.
  // Only H.264: a file over the bitrate (ContainerBitrateExceedsLimit) whose picture this browser
  // decodes, HEVC say, the server would otherwise still copy when the file doesn't name the
  // picture's own bitrate. That stream is as large as the file, and HEVC in TS is what hls.js in
  // Firefox (Zen on a Mac, 2026-11-18) can't play.
  const ts = reencodesVideo(reasons) && url.searchParams.get('VideoCodec')?.split(',')[0] === 'h264'
  if (ts) {
    url.searchParams.set('SegmentContainer', 'ts')
    url.searchParams.set('VideoCodec', 'h264')
  }
  // Short segments. The server hands a segment over only once the next one has begun, so after a
  // start, a jump or a switch the picture waits for two of them to be made: with the default
  // 3-second ones a converted 4K film moved after 4–5 s. One-second ones start sooner but come as
  // so many requests that a slow connection stalls between them; two seconds is between.
  // A remux can moreover only cut the stream where the file has keyframes. Aiming at longer
  // segments, the server's playlist and its ffmpeg cut alike from the start, but once a seek
  // restarts ffmpeg they cut differently (Jellyfin 10.11): each segment then holds other minutes
  // than the playlist says, and picture, sound and subtitles fall out of step. One segment per
  // keyframe leaves nothing to disagree on. A TS transcode cuts where it puts the keyframes, so
  // its 2-second segments stay where the playlist says after a seek (0.03 s, as 1-second ones).
  url.searchParams.set('SegmentLength', ts ? '2' : '1')
  return { url: url.href, ts }
}

/** The audio track a version plays, as its address asks the server for it. */
function audioIndexOf(src: PlaybackSource): number | undefined {
  const asked = new URL(src.url, location.href).searchParams.get('AudioStreamIndex')
  return asked != null ? Number(asked) : (src.mediaSource.DefaultAudioStreamIndex ?? undefined)
}

/**
 * Keeps the server's "continue watching" state in sync with the player, across version switches
 * (another audio track or quality is another play session on the server).
 */
export function createReporter(item: BaseItemDto, video: HTMLVideoElement, resumeAt: number) {
  const api = getApi()
  const sessionApi = getSessionApi(api)
  let source: PlaybackSource | undefined
  let pendingStart = false
  // The last position actually shown. The element's clock reads 0 while a source loads, and
  // reporting that would wipe the saved position, so only trust it once a frame is there.
  let position = resumeAt
  // The subtitle stream showing (-1: none): drawn here, so the server only knows it from us.
  let subtitleIndex = -1
  const follow = () => {
    if (!pendingStart && !video.seeking && video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) position = video.currentTime
  }
  video.addEventListener('timeupdate', follow)

  const info = (src: PlaybackSource) =>
    playbackReport({
      itemId: idOf(item),
      mediaSourceId: idOf(src.mediaSource),
      playSessionId: src.playSessionId,
      method: src.method,
      // Which tracks: the dashboard (and other apps) show them.
      audio: audioIndexOf(src),
      subtitle: subtitleIndex,
      positionTicks: Math.floor(position * TICKS_PER_SECOND),
      paused: video.paused,
    })

  return {
    /** The source now loading; ends the previous one's session on the server. */
    use(next: PlaybackSource) {
      if (source === next) return
      if (source) sessionApi.reportPlaybackStopped({ playbackStopInfo: info(source) }).catch(quietly('reporting playback stopped'))
      source = next
      pendingStart = true
    },
    playing() {
      if (!source || !pendingStart) return
      pendingStart = false
      position = video.currentTime
      sessionApi.reportPlaybackStart({ playbackStartInfo: info(source) }).catch(quietly('reporting playback started'))
    },
    progress() {
      if (source && !pendingStart) sessionApi.reportPlaybackProgress({ playbackProgressInfo: info(source) }).catch(quietly('reporting progress'))
    },
    stop() {
      return source ? sessionApi.reportPlaybackStopped({ playbackStopInfo: info(source) }).catch(quietly('reporting playback stopped')) : Promise.resolve()
    },
    /** The subtitles now showing, by their stream in the file (-1: none). */
    subtitles(index: number) {
      subtitleIndex = index
    },
    /** The player plays on (another episode): this title's reporting lets go of it. */
    dispose() {
      video.removeEventListener('timeupdate', follow)
    },
    /** Leaving over the credits: the title counts as watched, as if it had played to its end. */
    finish() {
      if (item.RunTimeTicks) position = item.RunTimeTicks / TICKS_PER_SECOND
      return this.stop()
    },
    /** For a closing page: keepalive lets the request outlive it, so the server stops transcoding. */
    stopOnUnload() {
      if (!source) return
      fetch(`${api.basePath}/Sessions/Playing/Stopped`, {
        method: 'POST',
        keepalive: true,
        headers: { 'Content-Type': 'application/json', Authorization: api.authorizationHeader },
        body: JSON.stringify(info(source)),
      }).catch(quietly('reporting playback stopped on leaving'))
    },
  }
}
