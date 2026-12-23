import type { MediaSourceInfo, MediaStream } from '@jellyfin/sdk/lib/generated-client/models'
import { describe, expect, it } from 'vitest'
import {
  accountBitrateCap,
  accountLimit,
  BITRATE_FRESH_MS,
  cachedBitrate,
  chooseDelivery,
  engineTrackId,
  fileUrl,
  libVlcDeviceProfile,
  libVlcPlaybackInfo,
  libVlcStart,
  subtitleFileUrl,
  subtitleSlaves,
  measureBitrate,
  playbackReport,
  reencodesVideo,
  REMUX_REASONS,
  streamingBitrate,
  UNMEASURED_BITRATE,
  usableBitrate,
  type MeasuredBitrate,
} from './delivery'
import { fakeApi } from './fakeApi'

const context = { serverUrl: 'https://tv.example/jellyfin', itemId: 'item', playSessionId: 'play', deviceId: 'dev', accessToken: 'TOKEN' }
const transcoding = '/videos/item/main.m3u8?DeviceId=dev&MediaSourceId=src&TranscodeReasons=ContainerBitrateExceedsLimit%2CVideoBitrateNotSupported&api_key=TOKEN'

describe('choosing how a title is delivered', () => {
  it.each<[string, MediaSourceInfo, string, string | undefined]>([
    // An episode at 3.9 Mbit/s for an account limited to 8: the file.
    ['an episode under the limit', { Id: 'src', Container: 'mkv', Bitrate: 3_900_000, SupportsDirectPlay: true, SupportsDirectStream: true }, 'file', 'DirectPlay'],
    // A 46 Mbit/s film over it: the server's conversion.
    ['a film over the limit', { Id: 'src', Container: 'mkv', Bitrate: 46_000_000, SupportsDirectPlay: false, SupportsDirectStream: false, TranscodingUrl: transcoding }, 'converted', 'Transcode'],
    ['the file streamed, nothing to convert', { Id: 'src', Container: 'mp4', SupportsDirectPlay: false, SupportsDirectStream: true }, 'file', 'DirectStream'],
    ['a remux offered over streaming the file', { Id: 'src', Container: 'mkv', SupportsDirectPlay: false, SupportsDirectStream: true, TranscodingUrl: transcoding }, 'converted', 'Transcode'],
    // Transcoding off on the server, and over the limit: nothing, whatever ErrorCode says (null).
    ['neither', { Id: 'src', Container: 'mkv', SupportsDirectPlay: false, SupportsDirectStream: false }, 'none', undefined],
  ])('%s', (_, source, kind, method) => {
    const delivery = chooseDelivery(source, context)
    expect(delivery.kind).toBe(kind)
    expect('method' in delivery ? delivery.method : undefined).toBe(method)
  })

  it('addresses the file itself', () => {
    const delivery = chooseDelivery({ Id: 'src', Container: 'mkv,webm', SupportsDirectPlay: true }, context)
    expect(delivery).toMatchObject({ url: 'https://tv.example/jellyfin/Videos/item/stream.mkv?static=true&mediaSourceId=src&playSessionId=play&deviceId=dev&ApiKey=TOKEN' })
  })

  it('names the version of the file, and leaves the container out where asked', () => {
    const source = { Id: 'src', Container: 'mkv', ETag: 'e t' }
    expect(fileUrl(source, context)).toBe('https://tv.example/jellyfin/Videos/item/stream.mkv?static=true&mediaSourceId=src&playSessionId=play&deviceId=dev&tag=e%20t&ApiKey=TOKEN')
    expect(fileUrl(source, context, { extension: false })).toMatch(/\/Videos\/item\/stream\?static=true&/)
  })

  it('addresses the conversion on the server, with its reasons', () => {
    const delivery = chooseDelivery({ Id: 'src', SupportsDirectPlay: false, TranscodingUrl: transcoding }, context)
    expect(delivery).toMatchObject({ url: `https://tv.example/jellyfin${transcoding}`, reasons: ['ContainerBitrateExceedsLimit', 'VideoBitrateNotSupported'] })
  })
})

describe('the bitrate asked for', () => {
  it.each([
    [{ estimate: 30_000_000, accountCap: 8_000_000 }, 8_000_000],
    [{ estimate: 5_000_000, accountCap: 8_000_000 }, 5_000_000],
    [{ estimate: 30_000_000 }, 30_000_000],
    [{}, 1_000_000_000],
    // Measuring failed: a middle bitrate, not the most, and still no more than the account's.
    [{ estimate: 'failed' as const }, UNMEASURED_BITRATE],
    [{ estimate: 'failed' as const, accountCap: 4_000_000 }, 4_000_000],
  ])('%o: %i', (input, bitrate) => expect(streamingBitrate(input)).toBe(bitrate))

  it('takes the account’s limit for a play, none where the profile can’t be had', async () => {
    await expect(accountLimit(async () => ({ Policy: { RemoteClientBitrateLimit: 8_000_000 } as never }))).resolves.toBe(8_000_000)
    await expect(accountLimit(() => Promise.reject(new Error('offline')))).resolves.toBeUndefined()
  })

  it('reads the account’s limit, 0 meaning none', () => {
    expect(accountBitrateCap({ Policy: { RemoteClientBitrateLimit: 8_000_000 } as never })).toBe(8_000_000)
    expect(accountBitrateCap({ Policy: { RemoteClientBitrateLimit: 0 } as never })).toBeUndefined()
    expect(accountBitrateCap(undefined)).toBeUndefined()
  })

  it('leaves headroom on a measured line', () => {
    expect(usableBitrate(10_000_000)).toBe(7_000_000)
    expect(usableBitrate(100_000)).toBe(1_500_000)
  })
})

describe('what libVLC says it plays', () => {
  const profile = libVlcDeviceProfile(8_000_000)
  it('plays MKV with every codec the library has, up to the bitrate', () => {
    const video = profile.DirectPlayProfiles?.[0]
    expect(video?.Container).toContain('mkv')
    for (const codec of ['hevc', 'h264', 'av1', 'vp9']) expect(video?.VideoCodec?.split(',')).toContain(codec)
    for (const codec of ['aac', 'ac3', 'eac3', 'dts', 'truehd', 'opus', 'flac']) expect(video?.AudioCodec?.split(',')).toContain(codec)
    expect(profile.MaxStreamingBitrate).toBe(8_000_000)
    expect(profile.MaxStaticBitrate).toBe(8_000_000)
  })
  it('draws every subtitle format inside the file', () => {
    const embedded = profile.SubtitleProfiles?.filter((p) => p.Method === 'Embed').map((p) => p.Format)
    for (const format of ['ass', 'ssa', 'pgssub', 'dvdsub', 'subrip']) expect(embedded).toContain(format)
  })
  it('takes conversions as HLS in MPEG-TS, H.264 or HEVC with AAC', () => {
    expect(profile.TranscodingProfiles?.[0]).toMatchObject({ Container: 'ts', Protocol: 'hls', VideoCodec: 'h264,hevc', AudioCodec: 'aac' })
  })
  it('asks with conversion allowed, and only it after the file failed', () => {
    expect(libVlcPlaybackInfo({ userId: 'u', maxBitrate: 8_000_000 })).toMatchObject({ EnableTranscoding: true, EnableDirectPlay: true, MaxStreamingBitrate: 8_000_000 })
    expect(libVlcPlaybackInfo({ userId: 'u', maxBitrate: 8_000_000, allowFile: false })).toMatchObject({ EnableDirectPlay: false, EnableDirectStream: false })
  })
})

describe('the bitrate, measured now and then', () => {
  const setup = (kept?: MeasuredBitrate) => {
    let store = kept
    let measured = 0
    const ask = (server: string, now: number) =>
      cachedBitrate({
        server,
        read: () => store,
        write: (m) => (store = m),
        measure: async () => ++measured * 1_000_000,
        now: () => now,
      })
    return { ask, measured: () => measured, store: () => store }
  }

  it('measures once, then keeps it a while for that server', async () => {
    const { ask, measured, store } = setup()
    expect(await ask('a', 0)).toBe(1_000_000)
    expect(await ask('a', BITRATE_FRESH_MS - 1)).toBe(1_000_000)
    expect(measured()).toBe(1)
    expect(store()).toEqual({ server: 'a', bps: 1_000_000, at: 0 })
  })

  it('measures again once it is old, or for another server', async () => {
    const { ask, measured } = setup({ server: 'a', bps: 5, at: 0 })
    expect(await ask('a', BITRATE_FRESH_MS)).toBe(1_000_000)
    expect(await ask('b', BITRATE_FRESH_MS)).toBe(2_000_000)
    expect(measured()).toBe(2)
  })

  it('keeps nothing when measuring fails', async () => {
    let written = false
    const failing = cachedBitrate({ server: 'a', read: () => undefined, write: () => (written = true), measure: () => Promise.reject(new Error('timeout')) })
    await expect(failing).rejects.toThrow('timeout')
    expect(written).toBe(false)
  })
})

describe('measuring the connection', () => {
  /** A server whose probes take these many milliseconds each, on a clock the test keeps. */
  const server = (durations: number[]) => {
    let clock = 0
    let n = 0
    const { api, asked } = fakeApi(() => {
      const ms = durations[n++]
      if (ms === undefined) throw new Error('refused')
      clock += ms
      return new ArrayBuffer(0)
    })
    return { measure: () => measureBitrate(api, () => clock), asked }
  }

  const sizes = (asked: { params: { get(name: string): string | null } }[]) => asked.map((a) => a.params.get('size'))

  it('stops at a probe slow enough to trust, giving up on a stalled one', async () => {
    const { measure, asked } = server([20, 10, 1010])
    // 500 kB in a second, without the wait.
    expect(await measure()).toBe(4_000_000)
    expect(sizes(asked)).toEqual(['1000', '1000', '500000'])
    expect(asked[2]?.config.timeout).toBe(8_000)
  })

  it('takes a slow answer for what it is, not for a slow line', async () => {
    // Half a second until anything comes, then 32 Mbit/s: through a tunnel to a busy server.
    const { measure, asked } = server([900, 500, 625, 1125])
    expect(await measure()).toBe(32_000_000)
    expect(sizes(asked)).toEqual(['1000', '1000', '500000', '2500000'])
  })

  it('takes the difference of two quick probes, whatever the wait', async () => {
    // 2 MB more in 100 ms more.
    expect(await server([100, 60, 100, 200]).measure()).toBe(160_000_000)
  })

  it('stays with a sensible value where the wait was longer than the probe itself', async () => {
    const bps = await server([800, 800, 400, 700]).measure()
    expect(bps).toBeGreaterThan(20_000_000)
    expect(Number.isFinite(bps)).toBe(true)
  })

  it('rejects when a probe fails', async () => {
    await expect(server([100, 100]).measure()).rejects.toThrow('refused')
  })
})

describe('the playback report', () => {
  it('is what the server reads', () => {
    expect(
      playbackReport({ itemId: 'i', mediaSourceId: 's', playSessionId: 'p', method: 'DirectPlay', audio: 1, subtitle: -1, positionTicks: 10_000, paused: true }),
    ).toEqual({
      ItemId: 'i',
      MediaSourceId: 's',
      PlaySessionId: 'p',
      PlayMethod: 'DirectPlay',
      AudioStreamIndex: 1,
      SubtitleStreamIndex: -1,
      PositionTicks: 10_000,
      IsPaused: true,
      CanSeek: true,
    })
  })
})

describe('whether the picture is re-encoded', () => {
  it('not when nothing is converted', () => expect(reencodesVideo([])).toBe(false))
  it('not when only the audio is converted', () => expect(reencodesVideo(['AudioCodecNotSupported', 'AudioChannelsNotSupported'])).toBe(false))
  it.each([...REMUX_REASONS])('not when the file is only repackaged: %s', (reason) => expect(reencodesVideo([reason])).toBe(false))
  it('when a video reason comes with remux reasons', () =>
    expect(reencodesVideo(['ContainerNotSupported', 'VideoCodecNotSupported', 'AudioCodecNotSupported'])).toBe(true))
  it('when the bitrate is over the limit', () => expect(reencodesVideo(['ContainerBitrateExceedsLimit'])).toBe(true))
})

describe("libVLC's track ids for Jellyfin's streams", () => {
  const audio = [
    { Index: 1, Type: 'Audio' as const },
    { Index: 2, Type: 'Audio' as const },
  ]
  const engine = [{ id: -1 }, { id: 3 }, { id: 4 }]
  it('skips the Disable entry and maps by order', () => {
    expect(engineTrackId(audio, 1, engine)).toBe(3)
    expect(engineTrackId(audio, 2, engine)).toBe(4)
  })
  it('gives nothing for an index not in the file', () => expect(engineTrackId(audio, 7, engine)).toBeUndefined())
  it('gives nothing for a track a conversion left out', () => {
    // A conversion carries one audio track; the source lists two.
    expect(engineTrackId(audio, 1, [{ id: -1 }, { id: 0 }])).toBe(0)
    expect(engineTrackId(audio, 2, [{ id: -1 }, { id: 0 }])).toBeUndefined()
  })
  it('maps subtitles by order', () => {
    const subtitles = [
      { Index: 5, Type: 'Subtitle' as const },
      { Index: 6, Type: 'Subtitle' as const },
    ]
    expect(engineTrackId(subtitles, 6, [{ id: -1 }, { id: 10 }, { id: 11 }])).toBe(11)
  })
})

const stream = (Type: 'Audio' | 'Subtitle', Index: number, Language: string, extra: Partial<MediaStream> = {}): MediaStream => ({ Type, Index, Language, ...extra })

describe('the tracks libVLC starts with', () => {
  // Japanese and a German dub; an external English file first, then German and English inside.
  const streams = [
    stream('Audio', 1, 'jpn'),
    stream('Audio', 2, 'ger'),
    stream('Subtitle', 3, 'eng', { IsExternal: true, Codec: 'subrip' }),
    stream('Subtitle', 4, 'ger'),
    stream('Subtitle', 5, 'eng'),
  ]
  const file = { kind: 'file' as const }
  const converted = { kind: 'converted' as const }
  const start = (args: Partial<Parameters<typeof libVlcStart>[0]> = {}) =>
    libVlcStart({ streams, delivery: file, defaultAudioIndex: 1, defaultSubtitleIndex: undefined, remembered: {}, ...args })

  it('lists the file’s own subtitles, then the text files beside it', () => {
    const { audioStreams, subtitleStreams } = start()
    expect(audioStreams.map((s) => s.Index)).toEqual([1, 2])
    expect(subtitleStreams.map((s) => s.Index)).toEqual([4, 5, 3])
  })
  it('leaves out a picture file beside the video', () => {
    const pictures = [...streams, stream('Subtitle', 6, 'fre', { IsExternal: true, Codec: 'dvdsub' })]
    expect(start({ streams: pictures }).subtitleStreams.map((s) => s.Index)).toEqual([4, 5, 3])
  })
  it('turns the subtitle’s place in the menu into its stream index', () => {
    // The first English in the menu is the file's own, stream 5.
    const { startSubtitle } = start({ remembered: { subtitle: { language: 'en', forced: false } } })
    expect(startSubtitle).toBe(5)
  })
  it('starts with the server’s audio and no subtitles when nothing is remembered', () => {
    expect(start()).toMatchObject({ startAudio: 1, startSubtitle: -1 })
  })
  it('lets the viewer’s own choice win over the remembered one', () => {
    const chosen = start({ remembered: { audio: 'de', subtitle: { language: 'en', forced: false } }, audio: 1, subtitle: 4 })
    expect(chosen).toMatchObject({ startAudio: 1, startSubtitle: 4 })
  })
  it('never asks again for the file as it is', () => {
    expect(start({ audio: 2, subtitle: 5 }).reask).toBeUndefined()
  })
  it('doesn’t ask again for a conversion with the server’s audio and no subtitles', () => {
    expect(start({ delivery: converted }).reask).toBeUndefined()
  })
  it('asks again for a conversion with other audio', () => {
    expect(start({ delivery: converted, remembered: { audio: 'de' } }).reask).toEqual({ audioStreamIndex: 2, subtitleStreamIndex: undefined })
  })
  it('asks again for a conversion with subtitles', () => {
    expect(start({ delivery: converted, subtitle: 5 }).reask).toEqual({ audioStreamIndex: 1, subtitleStreamIndex: 5 })
  })
})

describe('subtitleSlaves', () => {
  const inside = stream('Subtitle', 4, 'ger', { Codec: 'subrip' })
  const pgs = stream('Subtitle', 5, 'eng', { Codec: 'PGSSUB' })
  const beside = stream('Subtitle', 6, 'eng', { IsExternal: true, Codec: 'ass' })
  const subtitleStreams = [inside, pgs, beside]
  const url = (s: { Index?: number | null }, format: string) => `sub/${s.Index}.${format}`

  it('loads every text file beside the video with the file, after its own tracks', () => {
    const { slaves, engineOrder } = subtitleSlaves({ delivery: { kind: 'file' }, subtitleStreams, subtitle: 6, url })
    expect(slaves).toEqual([{ index: 6, url: 'sub/6.ass', selected: true }])
    expect(engineOrder.map((s) => s.Index)).toEqual([4, 5, 6])
  })
  it('brings the chosen text subtitle to a conversion as a file', () => {
    const { slaves, engineOrder } = subtitleSlaves({ delivery: { kind: 'converted' }, subtitleStreams, subtitle: 4, url })
    expect(slaves).toEqual([{ index: 4, url: 'sub/4.srt', selected: true }])
    expect(engineOrder.map((s) => s.Index)).toEqual([4])
  })
  it('leaves picture subtitles in a conversion to the server, which draws them in', () => {
    expect(subtitleSlaves({ delivery: { kind: 'converted' }, subtitleStreams, subtitle: 5, url }).slaves).toEqual([])
    expect(subtitleSlaves({ delivery: { kind: 'converted' }, subtitleStreams, subtitle: -1, url }).slaves).toEqual([])
  })
})

describe('subtitleFileUrl', () => {
  it('asks for the stream in its format, signed', () => {
    expect(subtitleFileUrl({ serverUrl: 'https://tv.example/jellyfin', itemId: 'i', accessToken: 't k' }, 'm', stream('Subtitle', 3, 'eng'), 'ass')).toBe(
      'https://tv.example/jellyfin/Videos/i/m/Subtitles/3/0/Stream.ass?ApiKey=t%20k',
    )
  })
})
