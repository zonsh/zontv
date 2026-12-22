import type { BaseItemDto, MediaSourceInfo, MediaStream } from '@jellyfin/sdk/lib/generated-client/models'
import { getMediaInfoApi } from '@jellyfin/sdk/lib/utils/api/media-info-api'
import { getSessionApi } from '@jellyfin/sdk/lib/utils/api/session-api'
import {
  accountLimit,
  audioOptions,
  avPlayerPlaybackInfo,
  avPlayerStart,
  avPlayerSubtitles,
  bcp47,
  cachedBitrate,
  chooseDelivery,
  idOf,
  measureBitrate,
  onlyAtHome,
  playbackReport,
  quietly,
  streamingBitrate,
  subtitleOptions,
  TICKS_PER_MS,
  usableBitrate,
  type Delivery,
  type MeasuredBitrate,
  type TrackChoice,
  type TrackOption,
} from '@zontv/core'
import { abilities } from './abilities'
import { askNow, meQuery } from './library'
import { queryClient } from './queryClient'
import { getApi, useSession, viewer } from './session'
import { getWords } from './words'

/**
 * Playing a title with AVPlayer: an MP4 as it is, an MKV repackaged by the server with its picture
 * untouched, anything else converted (core's avPlayer.ts says what and why).
 */

export interface Prepared {
  item: BaseItemDto
  source: MediaSourceInfo
  playSessionId: string
  delivery: Exclude<Delivery, { kind: 'none' }>
  audioStreams: MediaStream[]
  subtitleStreams: MediaStream[]
  /** The subtitles the player has itself, in its order. */
  engineSubtitles: MediaStream[]
  /** The menus, by core's names and order. */
  audio: TrackOption[]
  subtitles: TrackOption[]
  startAudio: number | undefined
  startSubtitle: number
  resumeMs: number
}

/** Why a title can't start: nothing it plays within the limit, or another problem (`cause`). */
export class PlaybackError extends Error {
  readonly reason: 'nothingPlayable' | 'request'
  readonly cause?: unknown
  constructor(reason: PlaybackError['reason'], cause?: unknown) {
    super(reason)
    this.reason = reason
    this.cause = cause
  }
}

let estimate: MeasuredBitrate | undefined

/** What a stream may use of the connection, measured at most every 15 minutes (core's rule). */
async function connectionBitrate(serverUrl: string): Promise<number | 'failed'> {
  try {
    const measured = await cachedBitrate({ server: serverUrl, read: () => estimate, write: (kept) => (estimate = kept), measure: () => measureBitrate(getApi()) })
    return usableBitrate(measured)
  } catch {
    return 'failed'
  }
}

export async function prepare(
  item: BaseItemDto,
  remembered: TrackChoice,
  { converted = false, audio, subtitle, fromMs }: { converted?: boolean; audio?: number; subtitle?: number; fromMs?: number } = {},
): Promise<Prepared> {
  const session = useSession.getState().session
  if (!session) throw new PlaybackError('request')
  const [bps, limit] = await Promise.all([connectionBitrate(session.serverUrl), accountLimit(() => askNow(queryClient, meQuery(session.userId)))])
  // The account's limit is for away from home; the server itself doesn't hold a TV beside it to that.
  const maxBitrate = streamingBitrate({ estimate: bps, accountCap: onlyAtHome(session.serverUrl) ? undefined : limit })

  const ask = async (tracks: { mediaSourceId?: string; audioStreamIndex?: number; subtitleStreamIndex?: number } = {}) => {
    try {
      const { data } = await getMediaInfoApi(getApi()).getPostedPlaybackInfo({
        itemId: idOf(item),
        playbackInfoDto: avPlayerPlaybackInfo({ userId: viewer().userId, maxBitrate, allowFile: !converted, ...tracks }, abilities()),
      })
      const source = data.MediaSources?.[0]
      if (!source || !data.PlaySessionId) throw new PlaybackError('request', new Error('PlaybackInfo had no source'))
      const delivery = chooseDelivery(source, {
        serverUrl: getApi().basePath,
        itemId: idOf(item),
        playSessionId: data.PlaySessionId,
        deviceId: useSession.getState().deviceId,
        accessToken: session.accessToken,
      })
      if (delivery.kind === 'none') throw new PlaybackError('nothingPlayable')
      return { source, delivery, playSessionId: data.PlaySessionId }
    } catch (error) {
      throw error instanceof PlaybackError ? error : new PlaybackError('request', error)
    }
  }

  let answer = await ask()
  const { audioStreams, subtitleStreams, startAudio, startSubtitle, reask } = avPlayerStart({
    streams: answer.source.MediaStreams ?? [],
    delivery: answer.delivery,
    defaultAudioIndex: answer.source.DefaultAudioStreamIndex,
    defaultSubtitleIndex: answer.source.DefaultSubtitleStreamIndex,
    remembered,
    audio,
    subtitle,
  })
  if (reask) answer = await ask({ mediaSourceId: idOf(answer.source), ...reask })

  const t = getWords()
  return {
    item,
    ...answer,
    audioStreams,
    subtitleStreams,
    engineSubtitles: avPlayerSubtitles(answer.source.MediaStreams ?? [], answer.delivery),
    audio: audioOptions(audioStreams, t),
    subtitles: subtitleOptions(subtitleStreams, t, { audioLanguage: bcp47(audioStreams.find((s) => s.Index === startAudio)?.Language), remembered }),
    startAudio,
    startSubtitle,
    resumeMs: fromMs ?? Math.floor((item.UserData?.PlaybackPositionTicks ?? 0) / TICKS_PER_MS),
  }
}

/** Telling the server what plays, for Continue watching on every device and the server's own page. */
export function reporter(prepared: Prepared) {
  const sessions = getSessionApi(getApi())
  const info = (positionMs: number, paused: boolean, audio: number | undefined, subtitle: number) =>
    playbackReport({
      itemId: idOf(prepared.item),
      mediaSourceId: idOf(prepared.source),
      playSessionId: prepared.playSessionId,
      method: prepared.delivery.method,
      audio,
      subtitle,
      positionTicks: Math.floor(positionMs * TICKS_PER_MS),
      paused,
    })
  type Args = Parameters<typeof info>
  return {
    started: (...args: Args) => sessions.reportPlaybackStart({ playbackStartInfo: info(...args) }).catch(quietly('reporting the start')),
    progress: (...args: Args) => sessions.reportPlaybackProgress({ playbackProgressInfo: info(...args) }).catch(quietly('reporting progress')),
    stopped: (...args: Args) => sessions.reportPlaybackStopped({ playbackStopInfo: info(...args) }).catch(quietly('reporting the stop')),
  }
}
