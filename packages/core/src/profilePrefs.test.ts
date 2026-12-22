import { describe, expect, it } from 'vitest'
import { fakeApi } from './fakeApi'
import { parseProfilePrefs, pinHash, prefChanges, profilePrefsOptions, rememberTrackChoice, withTrackChoice } from './profilePrefs'

describe('the profile’s stored settings', () => {
  it('reads back what was written, key by key', () => {
    const custom = {
      ...prefChanges.language('de'),
      ...prefChanges.skipIntros(true),
      ...prefChanges.subtitleSize('large'),
      ...prefChanges.pin(pinHash('user', '1234')),
      ...prefChanges.tracks('show', { audio: 'ja', subtitle: { language: 'de', forced: true, kind: 'signs' } }),
      ...prefChanges.hide('gone', new Date('2026-11-30T20:00:00Z')),
      // Another client's key: kept, not read.
      somethingElse: 'x',
    }
    expect(parseProfilePrefs(custom)).toEqual({
      language: 'de',
      skipIntros: true,
      subtitleSize: 'large',
      pin: pinHash('user', '1234'),
      tracks: { show: { audio: 'ja', subtitle: { language: 'de', forced: true, kind: 'signs' } } },
      hidden: new Map([['gone', '2026-11-30T20:00:00.000Z']]),
    })
  })

  it('stores it as the web always has', () => {
    expect(prefChanges.tracks('s1', { audio: 'de' })).toEqual({ 'tracks.s1': '{"audio":"de"}' })
    expect(prefChanges.pin(null)).toEqual({ pin: '' })
    expect(prefChanges.skipIntros(false)).toEqual({ skipIntros: 'false' })
  })

  it('leaves out what isn’t its own format', () => {
    expect(parseProfilePrefs({ language: 'fr', skipIntros: 'yes', subtitleSize: 'huge', pin: '', 'tracks.a': '{oops', 'tracks.b': '{"audio":3}' })).toEqual({ tracks: {}, hidden: new Map() })
  })

  it.each([
    ['merges a track change into what the show has', { 'tracks.s1': '{"audio":"ja","subtitle":"off"}', other: 'kept' }, { audio: 'de', subtitle: 'off' }],
    ['stores it as it is for a show with nothing yet', { other: 'kept' }, { audio: 'de' }],
  ])('%s', async (_, stored, expected) => {
    let written: { CustomPrefs?: Record<string, string> } | undefined
    const { api } = fakeApi(({ config }) => {
      if (config.method === 'POST') written = JSON.parse(String(config.data))
      else return { Id: 'zontv', CustomPrefs: stored }
    })
    await rememberTrackChoice({ api, userId: 'user' }, 's1', { audio: 'de' })
    expect(parseProfilePrefs(written?.CustomPrefs).tracks).toEqual({ s1: expected })
    // Other keys, the profile's and other clients', stay.
    expect(written?.CustomPrefs?.other).toBe('kept')
  })

  it('hashes a PIN the same on every client', () => {
    // FNV-1a of "user:1234", as the web has stored it since PINs came.
    expect(pinHash('user', '1234')).toBe('8457ce84')
    expect(pinHash('user', '1234')).not.toBe(pinHash('other', '1234'))
  })

  it('puts a chosen track in the cached copy, keeping the rest', () => {
    const subtitle = { language: 'de', forced: false }
    const prefs = parseProfilePrefs({ ...prefChanges.skipIntros(true), ...prefChanges.tracks('s1', { audio: 'ja', subtitle }), ...prefChanges.tracks('s2', { audio: 'de' }) })
    const after = withTrackChoice(prefs, 's1', { audio: 'de' })
    expect(after?.tracks).toEqual({ s1: { audio: 'de', subtitle }, s2: { audio: 'de' } })
    expect(after?.skipIntros).toBe(true)
    expect(withTrackChoice(prefs, 's3', { subtitle: 'off' })?.tracks.s3).toEqual({ subtitle: 'off' })
    // The cached copy is new, for the query's change to show; the old one is left as it was.
    expect(prefs.tracks.s1).toEqual({ audio: 'ja', subtitle })
    expect(withTrackChoice(undefined, 's1', { audio: 'de' })).toBeUndefined()
  })
})

describe('the profile settings query', () => {
  it('has one key, and asks for the viewer only when it runs', async () => {
    const { api } = fakeApi(() => ({ CustomPrefs: { language: 'de' } }))
    let asked = 0
    const options = profilePrefsOptions(() => (asked++, { api, userId: 'me' }), 'me')
    expect(options.queryKey).toEqual(['profilePrefs', 'me'])
    expect(asked).toBe(0)
    expect((await options.queryFn({})).language).toBe('de')
    expect(asked).toBe(1)
  })
})
