import type { CodecProfile, DeviceProfile, MediaStream, PlaybackInfoDto, ProfileCondition } from '@jellyfin/sdk/lib/generated-client/models'
import { CodecType, DlnaProfileType, EncodingContext, MediaStreamProtocol, ProfileConditionType, ProfileConditionValue, SubtitleDeliveryMethod } from '@jellyfin/sdk/lib/generated-client/models'
import { playbackInfo, type Delivery, type PlaybackRequest } from './delivery'
import { bcp47 } from './languages'
import type { TrackChoice } from './trackChoice'
import { startingTracks } from './trackPolicy'
import { STREAM_AUDIO_CHANNELS } from './tracks'

/**
 * How a title reaches AVPlayer (the Apple TV app). Unlike libVLC it reads no MKV and draws no ASS
 * or PGS, but it alone gives Dolby Vision, Atmos and the TV's own frame rate. So the server is told
 * exactly what AVPlayer plays: an MP4 as it is, and an MKV repackaged as HLS in fragmented MP4,
 * its picture (and AC-3, E-AC-3 or AAC sound) copied untouched. Only what's left is converted.
 *
 * What it plays is Apple's own word: the Apple TV 4K's technical specifications, and the HLS
 * Authoring Specification for Apple Devices (HEVC only in fMP4 and tagged hvc1, at most Main 10
 * level 5.1; H.264 at most High level 5.1 on tvOS; 60 frames; WebVTT the only subtitles).
 */

/** What this Apple TV decodes, asked of the device (the app's own module), since the models differ. */
export interface AvPlayerAbilities {
  /** In hardware: every Apple TV 4K. */
  hevc: boolean
  /** Dolby Vision in HEVC: the 2017 model has it, a plain A10 hasn't. */
  dolbyVision: boolean
  /** Only the newest chips. */
  av1: boolean
}

/** Where the device can't be asked: what every Apple TV 4K plays; Dolby Vision's HDR10 layer still shows. */
export const USUAL_ABILITIES: AvPlayerAbilities = { hevc: true, dolbyVision: false, av1: false }

/** Sound AVPlayer decodes: no DTS and no TrueHD, which the server converts to the first of these. */
const AUDIO = 'aac,ac3,eac3,alac,flac,mp3'

const condition = (Property: ProfileConditionValue, Condition: ProfileConditionType, Value: string, IsRequired = false): ProfileCondition => ({ Condition, Property, Value, IsRequired })

/** HDR as Jellyfin names it. HDR10+ and Dolby Vision over HDR10 or HLG play as those without their extra layer. */
function ranges({ dolbyVision }: AvPlayerAbilities): string {
  const plain = ['SDR', 'HDR10', 'HDR10Plus', 'HLG']
  // Profile 5, 8.1, 8.4 and 8.2. Profile 7 (a second layer, from discs) AVPlayer can't read: not
  // named, so the server takes that layer out as it repackages, and the HDR10 picture is left.
  const vision = ['DOVI', 'DOVIWithHDR10', 'DOVIWithHLG', 'DOVIWithSDR', 'DOVIWithHDR10Plus']
  return [...plain, ...(dolbyVision ? vision : [])].join('|')
}

export function avPlayerDeviceProfile(maxBitrate: number, abilities: AvPlayerAbilities): DeviceProfile {
  const modern = [...(abilities.hevc ? ['hevc'] : []), ...(abilities.av1 ? ['av1'] : [])]
  const video = ['h264', ...modern].join(',')
  const shared = [
    condition(ProfileConditionValue.IsInterlaced, ProfileConditionType.NotEquals, 'true'),
    condition(ProfileConditionValue.VideoFramerate, ProfileConditionType.LessThanEqual, '60'),
  ]
  const codecs: CodecProfile[] = [
    {
      Type: CodecType.Video,
      Codec: 'h264',
      Conditions: [
        ...shared,
        // Not High 10, which some anime is in: no Apple chip decodes it.
        condition(ProfileConditionValue.VideoProfile, ProfileConditionType.EqualsAny, 'high|main|baseline|constrained baseline'),
        condition(ProfileConditionValue.VideoRangeType, ProfileConditionType.EqualsAny, 'SDR'),
        condition(ProfileConditionValue.VideoLevel, ProfileConditionType.LessThanEqual, '51'),
      ],
    },
    ...(abilities.hevc
      ? [
          {
            Type: CodecType.Video,
            Codec: 'hevc',
            Conditions: [
              ...shared,
              condition(ProfileConditionValue.VideoProfile, ProfileConditionType.EqualsAny, 'main|main 10'),
              condition(ProfileConditionValue.VideoRangeType, ProfileConditionType.EqualsAny, ranges(abilities)),
              condition(ProfileConditionValue.VideoLevel, ProfileConditionType.LessThanEqual, '153'),
              // An MP4 tagged hev1 has sound and no picture; the server writes hvc1 as it repackages.
              condition(ProfileConditionValue.VideoCodecTag, ProfileConditionType.EqualsAny, 'hvc1|dvh1', true),
            ],
          },
        ]
      : []),
    ...(abilities.av1
      ? [{ Type: CodecType.Video, Codec: 'av1', Conditions: [...shared, condition(ProfileConditionValue.VideoRangeType, ProfileConditionType.EqualsAny, 'SDR|HDR10|HDR10Plus|HLG')] }]
      : []),
  ]
  return {
    Name: 'ZonTV AVPlayer',
    MaxStreamingBitrate: maxBitrate,
    MaxStaticBitrate: maxBitrate,
    MusicStreamingTranscodingBitrate: 384_000,
    DirectPlayProfiles: [{ Container: 'mp4,m4v,mov', Type: DlnaProfileType.Video, VideoCodec: video, AudioCodec: AUDIO }],
    TranscodingProfiles: [
      {
        Container: 'mp4',
        Type: DlnaProfileType.Video,
        Protocol: MediaStreamProtocol.Hls,
        VideoCodec: video,
        AudioCodec: AUDIO,
        Context: EncodingContext.Streaming,
        MaxAudioChannels: String(STREAM_AUDIO_CHANNELS),
        MinSegments: 2,
        BreakOnNonKeyFrames: false,
        // Every text subtitle comes with the stream, so changing it doesn't start the stream again.
        EnableSubtitlesInManifest: true,
      },
    ],
    ContainerProfiles: [],
    CodecProfiles: codecs,
    SubtitleProfiles: [
      // Inside an MP4 as it is, and beside a repackaged stream; ASS becomes WebVTT there, without
      // its styling. Pictures (PGS, VobSub) aren't named, so the server draws them in.
      { Format: 'mov_text', Method: SubtitleDeliveryMethod.Embed },
      { Format: 'vtt', Method: SubtitleDeliveryMethod.Hls },
    ],
  }
}

/** The PlaybackInfo question for AVPlayer. */
export function avPlayerPlaybackInfo(request: PlaybackRequest, abilities: AvPlayerAbilities): PlaybackInfoDto {
  return playbackInfo(avPlayerDeviceProfile(request.maxBitrate, abilities), request)
}

const PICTURES = new Set(['pgssub', 'pgs', 'hdmv_pgs_subtitle', 'dvdsub', 'dvd_subtitle', 'vobsub', 'dvbsub', 'dvb_subtitle', 'xsub'])

/** Subtitles that are pictures: only the server can show them, drawn into the film. */
export const drawnIn = (stream: Pick<MediaStream, 'Codec' | 'IsTextSubtitleStream'> | undefined): boolean =>
  !!stream && (stream.IsTextSubtitleStream === false || PICTURES.has((stream.Codec ?? '').toLowerCase()))

/**
 * The subtitles AVPlayer itself has, in its order: the MP4's own, or every text one the server
 * lists beside a repackaged stream (those kept in files of their own too).
 */
export function avPlayerSubtitles(streams: MediaStream[], delivery: Pick<Delivery, 'kind'>): MediaStream[] {
  const subtitles = streams.filter((s) => s.Type === 'Subtitle' && !drawnIn(s))
  return delivery.kind === 'file' ? subtitles.filter((s) => !s.IsExternal && s.Codec === 'mov_text') : subtitles
}

export interface AvPlayerStart {
  /** The file's audio streams and every subtitle, for the menus. */
  audioStreams: MediaStream[]
  subtitleStreams: MediaStream[]
  /** The stream indexes to start with (-1: no subtitles). */
  startAudio: number | undefined
  startSubtitle: number
  /** The tracks to ask the server for, where its first answer carries others (-1: no subtitles). */
  reask?: { audioStreamIndex: number | undefined; subtitleStreamIndex: number }
}

/**
 * The tracks a title starts with, and whether the server must be asked again with them: a
 * repackaged stream carries one audio track and has picture subtitles drawn in, and an MP4 played
 * as it is can't show subtitles kept outside it.
 */
export function avPlayerStart({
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
}): AvPlayerStart {
  const audioStreams = streams.filter((s) => s.Type === 'Audio' && !s.IsExternal)
  const subtitleStreams = streams.filter((s) => s.Type === 'Subtitle')
  const start = startingTracks({ streams, subtitles: subtitleStreams, serverAudioIndex: defaultAudioIndex, serverSubtitleIndex: defaultSubtitleIndex, remembered })
  const startAudio = audio ?? start.audioIndex
  const startSubtitle = subtitle ?? (start.subtitle >= 0 ? (subtitleStreams[start.subtitle]?.Index ?? -1) : -1)
  const otherAudio = delivery.kind === 'converted' && startAudio !== (defaultAudioIndex ?? undefined)
  // What the first answer draws in: the server's own choice, where that is a picture.
  const byDefault = delivery.kind === 'converted' ? (defaultSubtitleIndex ?? -1) : -1
  const otherSubtitle = needsServer({ streams, delivery, shown: byDefault, next: startSubtitle })
  return {
    audioStreams,
    subtitleStreams,
    startAudio,
    startSubtitle,
    ...((otherAudio || otherSubtitle) && { reask: { audioStreamIndex: startAudio, subtitleStreamIndex: startSubtitle } }),
  }
}

/**
 * Whether going from the subtitle `shown` to `next` takes a new stream from the server rather than
 * a switch in the player: to or from one drawn into the picture, or to one the file hasn't inside.
 */
export function needsServer({ streams, delivery, shown, next }: { streams: MediaStream[]; delivery: Pick<Delivery, 'kind'>; shown: number; next: number }): boolean {
  if (shown === next) return false
  const at = (index: number) => streams.find((s) => s.Type === 'Subtitle' && s.Index === index)
  if (drawnIn(at(shown)) || drawnIn(at(next))) return true
  return next >= 0 && !avPlayerSubtitles(streams, delivery).some((s) => s.Index === next)
}

/** A track as AVPlayer lists it. */
interface ListedTrack {
  language: string
}

/**
 * The player's own track for a stream, `streams` being the ones it has, in its order. The n-th is
 * the n-th, but a track with no language it knows may be missing from its list; then the stream is
 * found among those of its language.
 */
export function avPlayerTrack<T extends ListedTrack>(streams: MediaStream[], index: number, listed: T[]): T | undefined {
  const at = streams.findIndex((s) => s.Index === index)
  if (at < 0) return undefined
  if (listed.length === streams.length) return listed[at]
  const language = bcp47(streams[at]?.Language)
  const before = streams.slice(0, at).filter((s) => bcp47(s.Language) === language).length
  return listed.filter((t) => bcp47(t.language) === language)[before]
}
