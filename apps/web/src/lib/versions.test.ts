import type { BaseItemDto, MediaSourceInfo, MediaStream } from '@jellyfin/sdk/lib/generated-client/models'
import { PlayMethod } from '@jellyfin/sdk/lib/generated-client/models'
import { UNLIMITED_BITRATE } from '@zontv/core'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { en } from '../i18n/en'
import type { PlaybackSource, ResolveOptions } from './playback'

// The server's answers, made up here: what a source converts is set by each test's file.
const resolveSource = vi.fn<(item: BaseItemDto, probe: HTMLVideoElement, options?: ResolveOptions) => Promise<PlaybackSource>>()
vi.mock('./playback', () => ({ resolveSource }))
vi.mock('./session', () => ({ getApi: () => ({ basePath: 'http://tv.test/jellyfin', accessToken: 'token' }) }))
vi.mock('./queryClient', () => ({ queryClient: {} }))
vi.mock('./timeline', () => ({ nextEpisodeQuery: () => ({}) }))
vi.mock('./assSubtitles', () => ({ canDrawAss: false, drawAssSubtitles: () => undefined }))
vi.mock('./pictureSubtitles', () => ({ drawPictureSubtitles: () => undefined }))
vi.mock('./prepareSubtitles', () => ({ prepareSubtitles: () => undefined }))

const { qualityRungs, setUpPlayback, subtitleMenu } = await import('./versions')

/** What the server would measure the connection at, for Auto. */
const MEASURED = 20_000_000

function subtitle(index: number, language: string): MediaStream {
  return {
    Type: 'Subtitle',
    Index: index,
    Language: language,
    Codec: 'srt',
    IsTextSubtitleStream: true,
    DeliveryMethod: 'External',
    DeliveryUrl: `/Videos/film/src/Subtitles/${index}/0/Stream.srt`,
  }
}

/** A film with an English (default) and a German track, and German and English subtitles in that order. */
function film({ width, height, bitrate }: { width: number; height: number; bitrate: number }, subtitles = [subtitle(3, 'ger'), subtitle(4, 'eng')]) {
  const streams: MediaStream[] = [
    { Type: 'Video', Index: 0, Width: width, Height: height, Codec: 'hevc' },
    { Type: 'Audio', Index: 1, Language: 'eng', Codec: 'eac3', Channels: 6, IsDefault: true },
    { Type: 'Audio', Index: 2, Language: 'ger', Codec: 'ac3', Channels: 6 },
    ...subtitles,
  ]
  const mediaSource: MediaSourceInfo = { Id: 'src', Bitrate: bitrate, DefaultAudioStreamIndex: 1, MediaStreams: streams }
  const item: BaseItemDto = { Id: 'film', Type: 'Movie', MediaSources: [mediaSource] }
  // The file plays as is within the bitrate asked for and at its own size; otherwise it's converted.
  resolveSource.mockImplementation(async (_item, _probe, options = {}) => {
    const audio = options.audio?.audioStreamIndex ?? 1
    const rate = options.maxBitrate ?? MEASURED
    // Subtitles burnt in convert the picture whatever the bitrate.
    const converts = rate < bitrate || (!!options.maxSize && options.maxSize.height < height) || options.burnIn !== undefined
    if (!converts) {
      return { url: `http://tv.test/Videos/film/stream?Static=true&AudioStreamIndex=${audio}`, isHls: false, method: PlayMethod.DirectPlay, mediaSource, playSessionId: 'p', transcodeReasons: [] }
    }
    const size = `${options.maxSize ? `&maxHeight=${options.maxSize.height}` : ''}${options.burnIn !== undefined ? `&SubtitleStreamIndex=${options.burnIn}&SubtitleMethod=Encode` : ''}`
    return {
      url: `http://tv.test/videos/film/main.m3u8?AudioStreamIndex=${audio}&VideoBitrate=${Math.min(rate, bitrate)}&AudioBitrate=384000${size}`,
      isHls: true,
      method: PlayMethod.Transcode,
      mediaSource,
      playSessionId: 'p',
      transcodeReasons: ['ContainerBitrateExceedsLimit'],
    }
  })
  return item
}

const UHD = { width: 3840, height: 2160, bitrate: 60_000_000 }
const HD = { width: 1920, height: 1080, bitrate: 8_000_000 }
const probe = {} as HTMLVideoElement

beforeEach(() => vi.stubGlobal('location', { href: 'http://tv.test/' }))
afterEach(() => {
  vi.unstubAllGlobals()
  resolveSource.mockReset()
})

describe('the qualities a picture is offered at', () => {
  it('goes up to its own, by width or by height', () => {
    expect(qualityRungs({ Width: 3840, Height: 2160 }).map((q) => q.label)).toEqual(['2160p', '1440p', '1080p', '720p', '480p'])
    // Wider than 16:9: 2160p all the same.
    expect(qualityRungs({ Width: 3840, Height: 1600 }).map((q) => q.label)).toEqual(['2160p', '1440p', '1080p', '720p', '480p'])
    // A "1080p" file a few lines short.
    expect(qualityRungs({ Width: 1916, Height: 1078 }).map((q) => q.label)).toEqual(['1080p', '720p', '480p'])
    expect(qualityRungs({ Width: 720, Height: 576 }).map((q) => q.label)).toEqual(['480p'])
    expect(qualityRungs(undefined)).toEqual([])
  })
})

describe('the subtitle menu', () => {
  it('puts the tracks in core’s order and finds the one to start with in it', () => {
    expect(subtitleMenu([{ order: 2 }, { order: 0 }, { order: 1 }], 0)).toEqual({ fileOrder: [1, 2, 0], subtitle: 2 })
    expect(subtitleMenu([{ order: 1 }, { order: 0 }], -1)).toEqual({ fileOrder: [1, 0], subtitle: -1 })
  })
})

describe('setting up playback', () => {
  it('starts a 4K file at Auto, and offers the file itself beside it and each quality below', async () => {
    const setup = await setUpPlayback(film(UHD), probe, en)
    expect(setup.versions.map((v) => v.qualityId)).toEqual(['auto'])
    expect(setup.initial.transcodeReasons).toEqual(['ContainerBitrateExceedsLimit'])

    const all = await setup.allVersions()
    const ids = ['auto', 'original', '2160p', '1440p', '1080p', '720p', '480p']
    // In menu order, each quality in both audio tracks.
    expect(all.map((v) => v.qualityId)).toEqual(ids.flatMap((id) => [id, id]))
    expect(new Set(all.map((v) => v.audio)).size).toBe(2)
    // The version playing is the same one in the full set: Auto in English was asked for once.
    expect(all.find((v) => v.src === setup.versions[0]!.src)?.source).toBe(setup.initial)
    const autoAsks = resolveSource.mock.calls.filter(([, , o]) => !o?.maxBitrate && (o?.audio?.audioStreamIndex ?? 1) === 1)
    expect(autoAsks).toHaveLength(1)
    expect(all.find((v) => v.qualityId === 'original')?.source.transcodeReasons).toEqual([])
  })

  it('offers no Original where Auto already plays the file, nor the file’s own size', async () => {
    const setup = await setUpPlayback(film(HD), probe, en)
    expect(setup.versions.map((v) => [v.qualityId, v.qualityDetail?.split(' · ')[0]])).toEqual([['auto', en.player.original]])

    const all = await setup.allVersions()
    expect(all.map((v) => v.qualityId)).toEqual(['auto', 'auto', '720p', '720p', '480p', '480p'])
  })

  it('starts beside Auto with the kept quality where the title has it', async () => {
    const setup = await setUpPlayback(film(UHD), probe, en, {}, '720p')
    expect(setup.versions.map((v) => v.qualityId)).toEqual(['auto', '720p'])
    expect(resolveSource).toHaveBeenCalledWith(expect.anything(), probe, expect.objectContaining({ maxBitrate: 4_000_000, maxSize: { width: 1280, height: 720 } }))
  })

  it('keeps Original only where Auto converts', async () => {
    const big = await setUpPlayback(film(UHD), probe, en, {}, 'original')
    expect(big.versions.map((v) => v.qualityId)).toEqual(['auto', 'original'])
    expect(resolveSource).toHaveBeenCalledWith(expect.anything(), probe, expect.objectContaining({ maxBitrate: UNLIMITED_BITRATE }))

    const small = await setUpPlayback(film(HD), probe, en, {}, 'original')
    expect(small.versions.map((v) => v.qualityId)).toEqual(['auto'])
  })

  it('orders the subtitles the viewer’s language first, as WebVTT', async () => {
    const setup = await setUpPlayback(film(HD), probe, en)
    expect(setup.tracks.map((tr) => tr.srcLang)).toEqual(['en', 'de'])
    expect(setup.subtitleIndexes).toEqual([4, 3])
    expect(setup.tracks[0]!.src).toMatch(/\/Subtitles\/4\/0\/Stream\.vtt$/)
  })
})

describe('DVD subtitles, which come only burnt into the picture', () => {
  /** A German DVD track (its pictures the server can only burn in) beside English text. */
  const dvd: MediaStream = { Type: 'Subtitle', Index: 5, Language: 'ger', Codec: 'dvdsub', IsTextSubtitleStream: false, DeliveryMethod: 'Encode' }
  const burnAsks = () => resolveSource.mock.calls.map(([, , o]) => o?.burnIn).filter((b) => b !== undefined)

  it('are in the menu, drawn by nothing, and asked for only once chosen', async () => {
    const setup = await setUpPlayback(film(HD, [dvd, subtitle(4, 'eng')]), probe, en)
    expect(setup.tracks.map((tr) => tr.srcLang)).toEqual(['en', 'de'])
    expect(setup.burned).toEqual([false, true])
    expect(setup.burning).toBe(-1)
    expect(setup.subtitleIndexes).toEqual([4, 5])
    expect(setup.tracks[1]!.render).toBeTypeOf('function')
    expect(setup.initial.url).not.toContain('SubtitleStreamIndex')
    expect(burnAsks()).toEqual([])
  })

  it('come in versions of their own, in the audio playing, and go again without them', async () => {
    const setup = await setUpPlayback(film(HD, [dvd, subtitle(4, 'eng')]), probe, en)
    const german = [...setup.audioLanguages].find(([, language]) => language === 'de')![0]
    const withThem = await setup.versionsWith(1, german).first
    expect(withThem[0]!.audio).toBe(german)
    expect(withThem[0]!.src).toContain('SubtitleStreamIndex=5')
    expect(withThem[0]!.src).toContain('AudioStreamIndex=2')
    // Every audio and quality with them, none the file itself: the picture is converted.
    const every = await setup.versionsWith(1, german).all()
    expect(every.every((v) => v.src.includes('SubtitleStreamIndex=5'))).toBe(true)
    expect(every.some((v) => v.qualityId === 'original')).toBe(false)
    // Back without them: the versions from before, the first one the same.
    const without = await setup.versionsWith(-1, setup.defaultAudio).first
    expect(without[0]!.source).toBe(setup.initial)
    // A track that comes as a file needs no versions of its own.
    expect((await setup.versionsWith(0, setup.defaultAudio).first)[0]!.source).toBe(setup.initial)
  })

  it('start burnt in where they are the ones to start with', async () => {
    const remembered = { subtitle: { language: 'de', forced: false, kind: 'full' as const } }
    const setup = await setUpPlayback(film(HD, [dvd, subtitle(4, 'eng')]), probe, en, remembered)
    expect(setup.subtitle).toBe(setup.subtitleIndexes.indexOf(5))
    expect(setup.burning).toBe(setup.subtitle)
    expect(setup.initial.url).toContain('SubtitleStreamIndex=5')
    expect(setup.versions[0]!.source).toBe(setup.initial)
    expect((await setup.allVersions()).every((v) => v.src.includes('SubtitleStreamIndex=5'))).toBe(true)
  })
})
