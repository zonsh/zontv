import type { BaseItemDto, MediaSourceInfo, MediaStream, PlayMethod } from '@jellyfin/sdk/lib/generated-client/models'
import { getMediaInfoApi } from '@jellyfin/sdk/lib/utils/api/media-info-api'
import { getSessionApi } from '@jellyfin/sdk/lib/utils/api/session-api'
import {
  accountLimit,
  audioOptions,
  cachedBitrate,
  bcp47,
  chooseDelivery,
  idOf,
  libVlcPlaybackInfo,
  libVlcStart,
  measureBitrate,
  playbackReport,
  quietly,
  streamingBitrate,
  subtitleFileUrl,
  subtitleOptions,
  subtitleSlaves,
  TICKS_PER_MS,
  usableBitrate,
  type MeasuredBitrate,
  type SubtitleSlave,
  type Delivery,
  type TrackChoice,
  type TrackOption,
} from '@zontv/core'
import { askNow, meQuery } from './library'
import { queryClient } from './queryClient'
import { getApi, useSession, viewer } from './session'
import { getWords } from './words'

/**
 * Playing a title on the device. libVLC reads every container, codec and subtitle format the
 * library has (MKV, HEVC, AV1, DTS, TrueHD, ASS with its styling, PGS), so the file plays as it
 * is wherever the connection and the account's limit allow; above them the server converts it.
 * Core decides which (chooseDelivery); this asks the server and hands the player the answer.
 */

export interface Prepared {
  item: BaseItemDto
  source: MediaSourceInfo
  playSessionId: string
  delivery: Exclude<Delivery, { kind: 'none' }>
  /** The audio streams and the subtitles offered (the file's own, then text files beside it). */
  audioStreams: MediaStream[]
  subtitleStreams: MediaStream[]
  /** Subtitle files libVLC loads beside the video (core's subtitleSlaves). */
  slaves: SubtitleSlave[]
  /** The subtitles in the order libVLC lists its subtitle tracks, for their ids. */
  engineSubtitles: MediaStream[]
  /** The menus, by core's labels and order. */
  audio: TrackOption[]
  subtitles: TrackOption[]
  /** The stream indexes to start with (-1: no subtitles). */
  startAudio: number | undefined
  startSubtitle: number
  resumeMs: number
}

/** Why a title can't start: the server has nothing this device plays within the limit, or another problem. */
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

/**
 * What a stream may use of the connection, measured at most every 15 minutes per server (core's
 * rule), kept in memory. The measure is kept as it was taken and the headroom taken off after,
 * as on the web. A failed measure is `failed`, which core answers with a middle bitrate.
 */
async function connectionBitrate(): Promise<number | 'failed'> {
  try {
    const measured = await cachedBitrate({
      server: useSession.getState().session?.serverUrl ?? '',
      read: () => estimate,
      write: (kept) => (estimate = kept),
      measure: () => measureBitrate(getApi()),
    })
    return usableBitrate(measured)
  } catch {
    return 'failed'
  }
}

/**
 * Asks the server how this device plays the title, and picks the tracks to start with. With
 * `converted`, only the server's conversion (the file failed on this device, or the viewer asked).
 */
export async function prepare(
  item: BaseItemDto,
  remembered: TrackChoice,
  { converted = false, audio, subtitle, fromMs }: { converted?: boolean; audio?: number; subtitle?: number; fromMs?: number } = {},
): Promise<Prepared> {
  const session = useSession.getState().session
  if (!session) throw new PlaybackError('request')
  // The account's own limit away from home (core's accountLimit): the profile the player screen
  // reads too, asked now, so offline it's the cached one; failing, it plays with no limit known.
  const [bps, cap] = await Promise.all([connectionBitrate(), accountLimit(() => askNow(queryClient, meQuery(viewer().userId)))])
  // Every connection is taken as from away: the account's cap applies (core's default).
  const maxBitrate = streamingBitrate({ estimate: bps, accountCap: cap })

  const ask = async (tracks: { mediaSourceId?: string; audioStreamIndex?: number; subtitleStreamIndex?: number } = {}) => {
    try {
      const { data } = await getMediaInfoApi(getApi()).getPostedPlaybackInfo({
        itemId: idOf(item),
        playbackInfoDto: libVlcPlaybackInfo({ userId: viewer().userId, maxBitrate, allowFile: !converted, ...tracks }),
      })
      const source = data.MediaSources?.[0]
      // An answer with nothing in it is the server's trouble, not the limit: said as a failure.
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
  // Which tracks to start with, and whether the conversion must be asked for again with them (core's libVlcStart).
  const { audioStreams, subtitleStreams, startAudio, startSubtitle, reask } = libVlcStart({
    streams: answer.source.MediaStreams ?? [],
    delivery: answer.delivery,
    defaultAudioIndex: answer.source.DefaultAudioStreamIndex,
    defaultSubtitleIndex: answer.source.DefaultSubtitleStreamIndex,
    remembered,
    audio,
    subtitle,
  })
  if (reask) answer = await ask({ mediaSourceId: idOf(answer.source), ...reask })

  // Text subtitles the engine can't find inside what plays come as files of their own: those kept
  // beside the video, and on a conversion the one chosen (picture ones the server draws in).
  const { slaves, engineOrder } = subtitleSlaves({
    delivery: answer.delivery,
    subtitleStreams,
    subtitle: startSubtitle,
    url: (stream, format) =>
      subtitleFileUrl({ serverUrl: getApi().basePath, itemId: idOf(item), accessToken: session.accessToken }, idOf(answer.source), stream, format),
  })

  const t = getWords()
  const audioLanguage = bcp47(audioStreams.find((s) => s.Index === startAudio)?.Language)
  return {
    item,
    source: answer.source,
    playSessionId: answer.playSessionId,
    delivery: answer.delivery,
    audioStreams,
    subtitleStreams,
    slaves,
    engineSubtitles: engineOrder,
    audio: audioOptions(audioStreams, t),
    subtitles: subtitleOptions(subtitleStreams, t, { audioLanguage, remembered }),
    startAudio,
    startSubtitle,
    resumeMs: fromMs ?? Math.floor((item.UserData?.PlaybackPositionTicks ?? 0) / TICKS_PER_MS),
  }
}

/** Telling the server what plays, so "Continue watching" and the dashboard know, on every device. */
export function reporter(prepared: Prepared) {
  const sessions = getSessionApi(getApi())
  const method: PlayMethod = prepared.delivery.method
  const info = (positionMs: number, paused: boolean, audio: number | undefined, subtitle: number) =>
    playbackReport({
      itemId: idOf(prepared.item),
      mediaSourceId: idOf(prepared.source),
      playSessionId: prepared.playSessionId,
      method,
      audio,
      subtitle,
      positionTicks: Math.floor(positionMs * TICKS_PER_MS),
      paused,
    })
  return {
    started: (...args: Parameters<typeof info>) => sessions.reportPlaybackStart({ playbackStartInfo: info(...args) }).catch(quietly('reporting the start')),
    progress: (...args: Parameters<typeof info>) => sessions.reportPlaybackProgress({ playbackProgressInfo: info(...args) }).catch(quietly('reporting progress')),
    stopped: (...args: Parameters<typeof info>) => sessions.reportPlaybackStopped({ playbackStopInfo: info(...args) }).catch(quietly('reporting the stop')),
  }
}
