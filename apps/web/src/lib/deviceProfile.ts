import type { CodecProfile, DeviceProfile, DirectPlayProfile } from '@jellyfin/sdk/lib/generated-client/models'
import {
  CodecType,
  DlnaProfileType,
  EncodingContext,
  MediaStreamProtocol,
  ProfileConditionType,
  ProfileConditionValue,
  SubtitleDeliveryMethod,
} from '@jellyfin/sdk/lib/generated-client/models'
import { hdOnly } from '../tv/detect'
import { useDeviceSettings } from './preferences'
import { MAX_BITRATE, STREAM_AUDIO_CHANNELS } from '@zontv/core'

// The SDK's getBrowserDeviceProfile() only describes subtitles, which makes the server
// direct-play anything. This probes the browser so the server knows what it must transcode.

const VIDEO_PROBES: Record<string, string[]> = {
  h264: ['video/mp4; codecs="avc1.640029"'],
  hevc: ['video/mp4; codecs="hvc1.1.6.L120.90"', 'video/mp4; codecs="hev1.1.6.L120.90"'],
  av1: ['video/mp4; codecs="av01.0.08M.08"'],
  vp9: ['video/webm; codecs="vp9"', 'video/mp4; codecs="vp09.00.10.08"'],
  vp8: ['video/webm; codecs="vp8"'],
}

const AUDIO_PROBES: Record<string, string[]> = {
  aac: ['audio/mp4; codecs="mp4a.40.2"'],
  mp3: ['audio/mpeg'],
  opus: ['audio/webm; codecs="opus"', 'audio/mp4; codecs="opus"'],
  flac: ['audio/flac', 'audio/mp4; codecs="flac"'],
  vorbis: ['audio/webm; codecs="vorbis"'],
  ac3: ['audio/mp4; codecs="ac-3"'],
  eac3: ['audio/mp4; codecs="ec-3"'],
}

function supports(video: HTMLVideoElement, types: string[]): boolean {
  return types.some(
    (t) => video.canPlayType(t) !== '' || (typeof MediaSource !== 'undefined' && MediaSource.isTypeSupported(t)),
  )
}

function detect(video: HTMLVideoElement, probes: Record<string, string[]>): string[] {
  return Object.keys(probes).filter((codec) => supports(video, probes[codec] ?? []))
}

function condition(Condition: ProfileConditionType, Property: ProfileConditionValue, Value: string) {
  return { Condition, Property, Value, IsRequired: false }
}

/** Whether converted streams go to Apple's own HLS player, as Player.tsx decides it. */
function isAppleHls(video: HTMLVideoElement): boolean {
  return video.canPlayType('application/vnd.apple.mpegurl') !== '' && !/chrome|chromium|crios|edg|android/i.test(navigator.userAgent)
}

export function buildDeviceProfile(video: HTMLVideoElement): DeviceProfile {
  // Firefox (and Zen, built on it) says it plays HEVC, but on a Mac its stream never starts: a
  // friend's party waited forever on 10-bit HEVC (2026-11-18). There the server converts to H.264.
  const videoCodecs = detect(video, VIDEO_PROBES).filter((c) => c !== 'hevc' || !/firefox/i.test(navigator.userAgent))
  const audioCodecs = detect(video, AUDIO_PROBES)
  const has = (list: string[], ...codecs: string[]) => codecs.filter((c) => list.includes(c))
  // Safari and Apple's web view (apps/macos) open an MP4's HEVC only where the file calls it hvc1:
  // one that says hev1, as many do, fails at once. Repackaged by the server it says hvc1.
  const hvc1Only = videoCodecs.includes('hevc') && !video.canPlayType('video/mp4; codecs="hev1.1.6.L120.90"')
  // Their own HLS also takes Dolby's surround as it is (measured with HEVC and H.264 beside it).
  // Elsewhere hls.js feeds the stream, where it isn't known to work.
  const dolby = isAppleHls(video) ? has(audioCodecs, 'eac3', 'ac3') : []
  // HDR plays as it is on an HDR screen, and on an SDR one where the browser maps it down itself
  // (Chromium, Safari); Firefox shows it washed out, so there the server tone-maps it, as it does
  // wherever the viewer found the browser's own conversion pale (Settings).
  const hdr =
    !useDeviceSettings.getState().serverHdr &&
    (window.matchMedia('(dynamic-range: high)').matches || !/firefox/i.test(navigator.userAgent))

  const directPlay: DirectPlayProfile[] = [
    {
      Container: 'mp4,m4v',
      Type: DlnaProfileType.Video,
      VideoCodec: has(videoCodecs, 'h264', 'hevc', 'av1', 'vp9').join(','),
      AudioCodec: has(audioCodecs, 'aac', 'mp3', 'opus', 'flac', 'ac3', 'eac3').join(','),
    },
    {
      Container: 'webm',
      Type: DlnaProfileType.Video,
      VideoCodec: has(videoCodecs, 'vp8', 'vp9', 'av1').join(','),
      AudioCodec: has(audioCodecs, 'opus', 'vorbis').join(','),
    },
    { Container: 'mp3', Type: DlnaProfileType.Audio, AudioCodec: 'mp3' },
    { Container: 'm4a,mp4', Type: DlnaProfileType.Audio, AudioCodec: has(audioCodecs, 'aac', 'flac', 'opus').join(',') },
    { Container: 'flac', Type: DlnaProfileType.Audio, AudioCodec: has(audioCodecs, 'flac').join(',') },
  ]
  // No MKV as it is, though Firefox and Safari now say they "maybe" play it: Firefox reads a whole
  // episode (730 MB) before its first frame, over a home upload minutes of loading. Repackaged
  // into HLS the same picture and sound start at once, and the server only copies them.

  // Dolby Vision 8 carries an HDR10, HLG or SDR picture, HDR10+ an HDR10 one: the browser plays that
  // picture and passes over the rest. Profile 7's second layer isn't such a picture, and stays out.
  const ranges = ['SDR', 'DOVIWithSDR', ...(hdr ? ['HDR10', 'HDR10Plus', 'HLG', 'DOVIWithHDR10', 'DOVIWithHDR10Plus', 'DOVIWithHLG'] : [])].join('|')
  const codecProfiles: CodecProfile[] = [
    {
      // Browsers only decode 8-bit H.264.
      Type: CodecType.Video,
      Codec: 'h264',
      Conditions: [
        condition(ProfileConditionType.EqualsAny, ProfileConditionValue.VideoProfile, 'high|main|baseline|constrained baseline'),
        condition(ProfileConditionType.LessThanEqual, ProfileConditionValue.VideoLevel, '52'),
        condition(ProfileConditionType.LessThanEqual, ProfileConditionValue.VideoBitDepth, '8'),
        condition(ProfileConditionType.NotEquals, ProfileConditionValue.IsInterlaced, 'true'),
      ],
    },
    {
      Type: CodecType.Video,
      Codec: 'hevc',
      Conditions: [
        condition(ProfileConditionType.EqualsAny, ProfileConditionValue.VideoProfile, 'main|main 10'),
        condition(ProfileConditionType.EqualsAny, ProfileConditionValue.VideoRangeType, ranges),
        ...(hvc1Only ? [condition(ProfileConditionType.EqualsAny, ProfileConditionValue.VideoCodecTag, 'hvc1|dvh1')] : []),
      ],
    },
    {
      Type: CodecType.Video,
      Codec: 'av1',
      Conditions: [condition(ProfileConditionType.EqualsAny, ProfileConditionValue.VideoRangeType, ranges)],
    },
    // A TV that decodes no more than 1080p: the server makes anything larger smaller.
    ...(hdOnly
      ? [
          {
            Type: CodecType.Video,
            Conditions: [
              condition(ProfileConditionType.LessThanEqual, ProfileConditionValue.Width, '1920'),
              condition(ProfileConditionType.LessThanEqual, ProfileConditionValue.Height, '1088'),
            ],
          },
        ]
      : []),
  ]

  return {
    Name: 'ZonTV Web',
    MaxStreamingBitrate: MAX_BITRATE,
    MaxStaticBitrate: MAX_BITRATE,
    MusicStreamingTranscodingBitrate: 384_000,
    DirectPlayProfiles: directPlay.filter((p) => p.Type === DlnaProfileType.Audio || p.VideoCodec),
    // HLS in fMP4 segments plays everywhere (natively in Safari and current Chromium, hls.js
    // elsewhere). A picture this browser decodes is copied into it as is, so a remux (another audio
    // track of an AV1 or HEVC file) stays a remux; anything else becomes H.264, the first codec.
    TranscodingProfiles: [
      {
        Container: 'mp4',
        Type: DlnaProfileType.Video,
        Protocol: MediaStreamProtocol.Hls,
        VideoCodec: ['h264', ...has(videoCodecs, 'hevc', 'av1')].join(','),
        AudioCodec: [...has(audioCodecs, 'aac', 'mp3'), ...dolby].join(',') || 'aac',
        Context: EncodingContext.Streaming,
        MaxAudioChannels: String(STREAM_AUDIO_CHANNELS),
        MinSegments: 1,
        BreakOnNonKeyFrames: true,
      },
      {
        Container: 'mp3',
        Type: DlnaProfileType.Audio,
        AudioCodec: 'mp3',
        Protocol: MediaStreamProtocol.Http,
        Context: EncodingContext.Streaming,
        MaxAudioChannels: '2',
      },
    ],
    ContainerProfiles: [],
    CodecProfiles: codecProfiles,
    // Subtitles come as separate files, so they stay selectable and the video needn't be
    // re-encoded to burn them in: text of every kind fetched as WebVTT, and Blu-ray PGS pictures
    // drawn by libpgs (see versions.ts). Only DVD picture subtitles have to be burnt in, and only
    // once chosen: every request names the subtitles to burn in, or none (playback.ts).
    SubtitleProfiles: [
      ...['vtt', 'webvtt', 'srt', 'subrip', 'ass', 'ssa', 'mov_text'].map((Format) => ({ Format, Method: SubtitleDeliveryMethod.External })),
      { Format: 'pgssub', Method: SubtitleDeliveryMethod.External },
      { Format: 'dvdsub', Method: SubtitleDeliveryMethod.Encode },
    ],
  }
}
