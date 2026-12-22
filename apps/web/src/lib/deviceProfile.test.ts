import { afterEach, describe, expect, it, vi } from 'vitest'

// The device settings live in browser storage; here only the one setting the profile reads.
const settings = { serverHdr: false }
vi.mock('./preferences', () => ({ useDeviceSettings: { getState: () => settings } }))

// Whether the TV decodes no more than 1080p, as its app says.
const tv = { hdOnly: false }
vi.mock('../tv/detect', () => ({ get hdOnly() { return tv.hdOnly } }))

const { buildDeviceProfile } = await import('./deviceProfile')

const CHROME = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36'
const FIREFOX = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14.0; rv:140.0) Gecko/20100101 Firefox/140.0'

/** How each codec shows in a probe's MIME type. */
const MARKS: Record<string, RegExp> = { h264: /avc1/, hevc: /hvc1|hev1/, av1: /av01/, aac: /mp4a/, ac3: /ac-3/, eac3: /ec-3/, opus: /opus/ }

/** A browser that plays these codecs: what canPlayType says for the probes. */
function browser(userAgent: string, codecs: string[], hdrScreen = false) {
  vi.stubGlobal('navigator', { userAgent })
  vi.stubGlobal('window', { matchMedia: (query: string) => ({ matches: hdrScreen && query.includes('dynamic-range') }) })
  const plays = (type: string) => codecs.some((c) => MARKS[c]?.test(type))
  return { canPlayType: (type: string) => (plays(type) ? 'probably' : '') } as unknown as HTMLVideoElement
}

const videoCodecs = (profile: ReturnType<typeof buildDeviceProfile>) =>
  profile.DirectPlayProfiles?.find((p) => p.Container === 'mp4,m4v')?.VideoCodec?.split(',') ?? []

afterEach(() => vi.unstubAllGlobals())

describe('the device profile', () => {
  it('asks for no more than 1080p on a TV that decodes no more', () => {
    const widths = () => buildDeviceProfile(browser(CHROME, ['h264', 'hevc', 'aac'])).CodecProfiles?.flatMap((c) => c.Conditions ?? []).filter((c) => c.Property === 'Width')
    expect(widths()).toEqual([])
    tv.hdOnly = true
    expect(widths()?.map((c) => c.Value)).toEqual(['1920'])
    tv.hdOnly = false
  })

  it('direct-plays what the browser decodes', () => {
    const profile = buildDeviceProfile(browser(CHROME, ['h264', 'hevc', 'aac', 'ac3']))
    expect(videoCodecs(profile)).toEqual(['h264', 'hevc'])
    expect(profile.DirectPlayProfiles?.find((p) => p.Container === 'mp4,m4v')?.AudioCodec).toBe('aac,ac3')
  })

  it("doesn't trust Firefox with HEVC", () => {
    expect(videoCodecs(buildDeviceProfile(browser(FIREFOX, ['h264', 'hevc', 'aac'])))).toEqual(['h264'])
  })

  it('never direct-plays MKV, whatever the browser claims', () => {
    const profile = buildDeviceProfile(browser(CHROME, ['h264', 'hevc', 'av1', 'aac']))
    expect(profile.DirectPlayProfiles?.some((p) => p.Container?.split(',').includes('mkv'))).toBe(false)
  })

  describe("in Safari and the Mac app's web view", () => {
    const SAFARI = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.0 Safari/605.1.15'
    const safari = () => {
      const { canPlayType } = browser(SAFARI, ['h264', 'hevc', 'aac', 'ac3', 'eac3'])
      return { canPlayType: (type: string) => (type.includes('hev1') ? '' : type.includes('mpegurl') ? 'maybe' : canPlayType(type)) } as unknown as HTMLVideoElement
    }
    const hevcTags = (profile: ReturnType<typeof buildDeviceProfile>) =>
      profile.CodecProfiles?.find((c) => c.Codec === 'hevc')?.Conditions?.find((c) => c.Property === 'VideoCodecTag')?.Value
    const streamed = (profile: ReturnType<typeof buildDeviceProfile>) => profile.TranscodingProfiles?.[0]?.AudioCodec

    it('direct-plays HEVC only where the file says hvc1', () => {
      expect(hevcTags(buildDeviceProfile(safari()))).toBe('hvc1|dvh1')
      expect(hevcTags(buildDeviceProfile(browser(CHROME, ['h264', 'hevc', 'aac'])))).toBeUndefined()
    })

    it('keeps Dolby surround in a stream', () => {
      expect(streamed(buildDeviceProfile(safari()))).toBe('aac,eac3,ac3')
      expect(streamed(buildDeviceProfile(browser(CHROME, ['h264', 'aac', 'ac3', 'eac3'])))).toBe('aac')
    })
  })

  it('streams at most 5.1 audio', () => {
    const profile = buildDeviceProfile(browser(CHROME, ['h264', 'aac']))
    expect(JSON.stringify(profile.TranscodingProfiles)).toContain('"MaxAudioChannels":"6"')
  })
})
