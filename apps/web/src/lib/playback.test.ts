import type { BaseItemDto, MediaSourceInfo, MediaStream, PlaybackInfoDto } from '@jellyfin/sdk/lib/generated-client/models'
import { MediaStreamProtocol, PlayMethod } from '@jellyfin/sdk/lib/generated-client/models'
import { VIDEO_TRANSCODE_MAX } from '@zontv/core'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// The server's answers, made up here: each test says what it offers for what is asked.
const getPostedPlaybackInfo = vi.fn<(args: { itemId: string; playbackInfoDto: PlaybackInfoDto }) => Promise<{ data: unknown }>>()
vi.mock('@jellyfin/sdk/lib/utils/api/media-info-api', () => ({ getMediaInfoApi: () => ({ getPostedPlaybackInfo }) }))
vi.mock('./bandwidth', () => ({ maxStreamingBitrate: async () => MEASURED }))
vi.mock('./atHome', () => ({ viaHome: (question: (api: unknown) => unknown) => question({}) }))
vi.mock('./deviceProfile', () => ({ buildDeviceProfile: () => ({}) }))
vi.mock('./session', () => ({
  getApi: () => ({ basePath: 'http://tv.test/jellyfin', accessToken: 'token' }),
  jellyfin: { deviceInfo: { id: 'device' } },
  userId: () => 'user',
}))

const { burnedSubtitle, playsAudioAsIs, resolveSource, transcodeAddress } = await import('./playback')

/** What the connection measured, above what a converted picture is given. */
const MEASURED = 60_000_000
const probe = {} as HTMLVideoElement

function audio(index: number, isDefault = false): MediaStream {
  return { Type: 'Audio', Index: index, IsDefault: isDefault, Codec: 'aac' }
}

function source(streams: MediaStream[], extra: Partial<MediaSourceInfo> = {}): MediaSourceInfo {
  return { Id: 'src', MediaStreams: [{ Type: 'Video', Index: 0, Codec: 'hevc' }, ...streams], ...extra }
}

beforeEach(() => vi.stubGlobal('location', { href: 'http://tv.test/' }))
afterEach(() => {
  vi.unstubAllGlobals()
  getPostedPlaybackInfo.mockReset()
})

describe('whether the browser, opening the file, plays the chosen audio track', () => {
  it('does with the only track', () => {
    expect(playsAudioAsIs(source([audio(1)]), 1)).toBe(true)
    expect(playsAudioAsIs(source([]), 1)).toBe(true)
  })

  it('does with the first track when none is marked default, and not with another', () => {
    const file = source([audio(1), audio(2)])
    expect(playsAudioAsIs(file, 1)).toBe(true)
    expect(playsAudioAsIs(file, 2)).toBe(false)
  })

  it('does with the first track only when it is the default', () => {
    expect(playsAudioAsIs(source([audio(1, true), audio(2)]), 1)).toBe(true)
    // The browser takes the default; the server would say the first: they disagree, so neither.
    const laterDefault = source([audio(1), audio(2, true)])
    expect(playsAudioAsIs(laterDefault, 1)).toBe(false)
    expect(playsAudioAsIs(laterDefault, 2)).toBe(false)
  })

  it('leaves out tracks outside the file', () => {
    expect(playsAudioAsIs(source([audio(1), { ...audio(2), IsExternal: true }]), 1)).toBe(true)
  })
})

describe('the address of a converted stream', () => {
  const base = 'http://tv.test/jellyfin'
  const params = (url: string) => new URL(url).searchParams

  it('is the stream’s own playlist, not the master', () => {
    const { url } = transcodeAddress('/videos/film/master.m3u8?VideoCodec=h264', base, ['VideoCodecNotSupported'])
    expect(new URL(url).pathname).toBe('/jellyfin/videos/film/main.m3u8')
  })

  it('is MPEG-TS in 2-second segments for a picture converted to H.264', () => {
    const { url, ts } = transcodeAddress('/videos/film/master.m3u8?VideoCodec=h264,hevc', base, ['VideoCodecNotSupported'])
    expect(ts).toBe(true)
    expect(params(url).get('SegmentContainer')).toBe('ts')
    expect(params(url).get('VideoCodec')).toBe('h264')
    expect(params(url).get('SegmentLength')).toBe('2')
  })

  it('stays fMP4 in 1-second segments when HEVC comes first, or the picture is copied', () => {
    for (const [query, reasons] of [
      ['VideoCodec=hevc,h264', ['ContainerBitrateExceedsLimit']],
      ['VideoCodec=h264', ['ContainerNotSupported']],
      ['VideoCodec=h264', ['AudioCodecNotSupported']],
    ] as const) {
      const { url, ts } = transcodeAddress(`/videos/film/master.m3u8?${query}`, base, [...reasons])
      expect(ts).toBe(false)
      expect(params(url).get('SegmentContainer')).toBeNull()
      expect(params(url).get('SegmentLength')).toBe('1')
    }
  })

  it('asks for the chosen frame size', () => {
    const { url } = transcodeAddress('/videos/film/master.m3u8', base, [], { width: 1280, height: 720 })
    expect(params(url).get('maxWidth')).toBe('1280')
    expect(params(url).get('maxHeight')).toBe('720')
    expect(params(transcodeAddress('/videos/film/master.m3u8', base, []).url).get('maxWidth')).toBeNull()
  })
})

describe('asking the server how to play', () => {
  /** A file with two audio tracks, the first the default. */
  const file = source([audio(1, true), audio(2)], { DefaultAudioStreamIndex: 1 })
  const item: BaseItemDto = { Id: 'film', Type: 'Movie', MediaSources: [file] }
  const asked = () => getPostedPlaybackInfo.mock.calls.map(([{ playbackInfoDto: d }]) => ({ directPlay: d.EnableDirectPlay, bitrate: d.MaxStreamingBitrate, audio: d.AudioStreamIndex }))
  const answer = (offered: Partial<MediaSourceInfo>) => ({ data: { PlaySessionId: 'p', MediaSources: [{ ...file, ...offered }] } })
  const transcode = (reasons: string): Partial<MediaSourceInfo> => ({ TranscodingUrl: `/videos/film/master.m3u8?VideoCodec=h264&TranscodeReasons=${reasons}`, TranscodingSubProtocol: MediaStreamProtocol.Hls })

  it('plays the file as is when it can, asking once', async () => {
    getPostedPlaybackInfo.mockResolvedValue(answer({}))
    const played = await resolveSource(item, probe)
    expect(played.method).toBe(PlayMethod.DirectPlay)
    expect(asked()).toEqual([{ directPlay: true, bitrate: MEASURED, audio: undefined }])
  })

  it('asks for a remux at once for a track the file would not play', async () => {
    getPostedPlaybackInfo.mockResolvedValue(answer(transcode('DirectPlayError')))
    const played = await resolveSource(item, probe, { audio: { mediaSourceId: 'src', audioStreamIndex: 2 } })
    expect(played.method).toBe(PlayMethod.DirectStream)
    expect(asked()).toEqual([{ directPlay: false, bitrate: MEASURED, audio: 2 }])
  })

  it('asks again for a remux when the offered file would play another track than the default', async () => {
    getPostedPlaybackInfo.mockResolvedValueOnce(answer({ DefaultAudioStreamIndex: 2 })).mockResolvedValueOnce(answer(transcode('DirectPlayError')))
    const played = await resolveSource(item, probe)
    expect(played.isHls).toBe(true)
    expect(asked()).toEqual([
      { directPlay: true, bitrate: MEASURED, audio: undefined },
      { directPlay: false, bitrate: MEASURED, audio: 2 },
    ])
  })

  it('asks again at 20 Mbit/s when the picture is converted on a fast connection', async () => {
    getPostedPlaybackInfo.mockResolvedValue(answer(transcode('VideoCodecNotSupported')))
    const played = await resolveSource(item, probe)
    expect(played.method).toBe(PlayMethod.Transcode)
    expect(asked()).toEqual([
      { directPlay: true, bitrate: MEASURED, audio: undefined },
      { directPlay: true, bitrate: VIDEO_TRANSCODE_MAX, audio: undefined },
    ])
  })

  it('keeps a chosen quality’s bitrate', async () => {
    getPostedPlaybackInfo.mockResolvedValue(answer(transcode('VideoCodecNotSupported')))
    await resolveSource(item, probe, { maxBitrate: 40_000_000 })
    expect(asked()).toEqual([{ directPlay: true, bitrate: 40_000_000, audio: undefined }])
  })

  it('asks for burnt-in subtitles at a converted picture’s rate at once, not first at the full one', async () => {
    getPostedPlaybackInfo.mockResolvedValue(answer(transcode('SubtitleCodecNotSupported')))
    await resolveSource(item, probe, { burnIn: 5 })
    expect(asked()).toEqual([{ directPlay: true, bitrate: VIDEO_TRANSCODE_MAX, audio: undefined }])
  })

  it('names the subtitles to burn in, none (-1) unless asked, and always the source', async () => {
    getPostedPlaybackInfo.mockResolvedValue(answer({}))
    await resolveSource(item, probe)
    await resolveSource(item, probe, { burnIn: 5 })
    const dtos = getPostedPlaybackInfo.mock.calls.map(([{ playbackInfoDto: d }]) => [d.SubtitleStreamIndex, d.MediaSourceId])
    expect(dtos).toEqual([
      [-1, 'src'],
      [5, 'src'],
    ])
  })

  it('asks again naming the source where the title listed none and the subtitles didn’t count', async () => {
    const bare: BaseItemDto = { Id: 'film', Type: 'Movie' }
    getPostedPlaybackInfo
      .mockResolvedValueOnce(answer({ TranscodingUrl: '/videos/film/master.m3u8?VideoCodec=h264&SubtitleStreamIndex=3&SubtitleMethod=Encode' }))
      .mockResolvedValueOnce(answer(transcode('ContainerNotSupported')))
    const played = await resolveSource(bare, probe)
    expect(burnedSubtitle({ TranscodingUrl: new URL(played.url).pathname + new URL(played.url).search })).toBeUndefined()
    expect(getPostedPlaybackInfo.mock.calls.map(([{ playbackInfoDto: d }]) => d.MediaSourceId)).toEqual([undefined, 'src'])
  })
})

describe('the subtitles a converted stream has burnt in', () => {
  it('are the ones its address names to burn in', () => {
    expect(burnedSubtitle({ TranscodingUrl: '/videos/x/master.m3u8?SubtitleStreamIndex=3&SubtitleMethod=Encode' })).toBe(3)
    // The server names the method even when it burns in nothing.
    expect(burnedSubtitle({ TranscodingUrl: '/videos/x/master.m3u8?SubtitleMethod=Encode' })).toBeUndefined()
    expect(burnedSubtitle({ TranscodingUrl: '/videos/x/master.m3u8?SubtitleStreamIndex=-1&SubtitleMethod=Encode' })).toBeUndefined()
    expect(burnedSubtitle({})).toBeUndefined()
  })
})
