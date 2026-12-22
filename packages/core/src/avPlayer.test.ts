import type { MediaStream } from '@jellyfin/sdk/lib/generated-client/models'
import { describe, expect, it } from 'vitest'
import { avPlayerDeviceProfile, avPlayerPlaybackInfo, avPlayerStart, avPlayerSubtitles, avPlayerTrack, drawnIn, needsServer, USUAL_ABILITIES } from './avPlayer'

const audio = (Index: number, Language: string): MediaStream => ({ Index, Type: 'Audio', Language, Codec: 'eac3' })
const sub = (Index: number, Codec: string, more: Partial<MediaStream> = {}): MediaStream => ({ Index, Type: 'Subtitle', Language: 'ger', Codec, ...more })
const file = { kind: 'file' } as const
const converted = { kind: 'converted' } as const
const ranges = (abilities: Parameters<typeof avPlayerDeviceProfile>[1]) =>
  avPlayerDeviceProfile(1, abilities).CodecProfiles?.find((c) => c.Codec === 'hevc')?.Conditions?.find((c) => c.Property === 'VideoRangeType')?.Value?.split('|')

describe('what AVPlayer says it plays', () => {
  const profile = avPlayerDeviceProfile(40_000_000, { hevc: true, dolbyVision: true, av1: false })

  it('takes only MP4 as it is, and everything else as HLS in fragmented MP4', () => {
    expect(profile.DirectPlayProfiles?.map((p) => p.Container)).toEqual(['mp4,m4v,mov'])
    expect(profile.TranscodingProfiles).toMatchObject([{ Container: 'mp4', Protocol: 'hls', VideoCodec: 'h264,hevc' }])
  })

  it('never claims DTS or TrueHD, nor AV1 where the chip has none', () => {
    const said = JSON.stringify(profile)
    for (const codec of ['dts', 'truehd', 'av1', 'vp9']) expect(said).not.toContain(codec)
    expect(JSON.stringify(avPlayerDeviceProfile(1, { hevc: true, dolbyVision: true, av1: true }))).toContain('av1')
  })

  it('names Dolby Vision only where the chip decodes it, and never the second layer of a disc', () => {
    expect(ranges({ hevc: true, dolbyVision: true, av1: false })).toEqual(expect.arrayContaining(['DOVI', 'DOVIWithHDR10', 'HDR10', 'HLG']))
    expect(ranges({ hevc: true, dolbyVision: true, av1: false })).not.toContain('DOVIWithEL')
    expect(ranges(USUAL_ABILITIES)).toEqual(['SDR', 'HDR10', 'HDR10Plus', 'HLG'])
  })

  it('asks for the conversion alone where the file failed', () => {
    const info = avPlayerPlaybackInfo({ userId: 'u', maxBitrate: 8_000_000, allowFile: false }, USUAL_ABILITIES)
    expect(info).toMatchObject({ EnableDirectPlay: false, EnableDirectStream: false, EnableTranscoding: true, MaxStreamingBitrate: 8_000_000 })
  })
})

describe('the tracks a title starts with', () => {
  const streams = [audio(1, 'ger'), audio(2, 'jpn'), sub(3, 'subrip'), sub(4, 'PGSSUB'), sub(5, 'srt', { IsExternal: true })]

  it('asks again for another audio track, which a repackaged stream carries alone', () => {
    const input = { streams, defaultAudioIndex: 1, defaultSubtitleIndex: undefined, remembered: {}, audio: 2, subtitle: -1 }
    expect(avPlayerStart({ ...input, delivery: converted }).reask).toEqual({ audioStreamIndex: 2, subtitleStreamIndex: -1 })
    // An MP4 has them all inside.
    expect(avPlayerStart({ ...input, delivery: file }).reask).toBeUndefined()
  })

  it('takes a text subtitle from the stream, and asks for a picture one to be drawn in', () => {
    const input = { streams, delivery: converted, defaultAudioIndex: 1, defaultSubtitleIndex: undefined, remembered: {}, audio: 1 }
    expect(avPlayerStart({ ...input, subtitle: 3 }).reask).toBeUndefined()
    expect(avPlayerStart({ ...input, subtitle: 5 }).reask).toBeUndefined()
    expect(avPlayerStart({ ...input, subtitle: 4 }).reask).toEqual({ audioStreamIndex: 1, subtitleStreamIndex: 4 })
  })

  it('has a picture subtitle the server chose by itself taken out again', () => {
    const start = avPlayerStart({ streams, delivery: converted, defaultAudioIndex: 1, defaultSubtitleIndex: 4, remembered: {}, audio: 1, subtitle: -1 })
    expect(start.reask).toEqual({ audioStreamIndex: 1, subtitleStreamIndex: -1 })
  })
})

describe('subtitles in the player', () => {
  const streams = [sub(2, 'mov_text'), sub(3, 'subrip', { IsExternal: true }), sub(4, 'PGSSUB'), sub(5, 'ass')]

  it('has the MP4’s own, or every text one beside a repackaged stream', () => {
    expect(avPlayerSubtitles(streams, file).map((s) => s.Index)).toEqual([2])
    expect(avPlayerSubtitles(streams, converted).map((s) => s.Index)).toEqual([2, 3, 5])
  })

  it('switches by itself among its own, and asks the server for the rest', () => {
    const ask = (delivery: typeof file | typeof converted, shown: number, next: number) => needsServer({ streams, delivery, shown, next })
    expect(ask(converted, 2, 5)).toBe(false)
    expect(ask(converted, 5, -1)).toBe(false)
    expect(ask(converted, 5, 4)).toBe(true)
    expect(ask(converted, 4, -1)).toBe(true)
    expect(ask(file, -1, 2)).toBe(false)
    expect(ask(file, 2, 3)).toBe(true)
  })

  it('finds the player’s own track, though one it can’t name is missing from its list', () => {
    const text = [sub(1, 'ass', { Language: undefined }), sub(2, 'ass', { Language: 'eng' }), sub(3, 'ass', { Language: 'ger' }), sub(4, 'ass', { Language: 'ger' })]
    const all = [{ language: 'und' }, { language: 'en' }, { language: 'de', n: 1 }, { language: 'de', n: 2 }]
    expect(avPlayerTrack(text, 4, all)).toBe(all[3])
    expect(avPlayerTrack(text, 4, all.slice(1))).toBe(all[3])
    expect(avPlayerTrack(text, 1, all.slice(1))).toBeUndefined()
    expect(avPlayerTrack(text, -1, all)).toBeUndefined()
  })

  it('trusts the server on what is a picture, else the codec', () => {
    expect(drawnIn({ Codec: 'something', IsTextSubtitleStream: false })).toBe(true)
    expect(drawnIn({ Codec: 'DVDSUB' })).toBe(true)
    expect(drawnIn({ Codec: 'ass' })).toBe(false)
    expect(drawnIn(undefined)).toBe(false)
  })
})
