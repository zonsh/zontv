import type { BaseItemDto } from '@jellyfin/sdk/lib/generated-client/models'
import { describe, expect, it } from 'vitest'
import { bitrate, cardLine, clock, episodeCode, episodeLabel, fsk, isolated, minutesLeft, parseServerDate, playLabel, seasonName, timeLeft, titleFacts } from './format'
import { coreWords } from './coreWords'
import type { DurationWords, EpisodeWords, NumberWords } from './words'

// As the web app's catalogs have them.
const de: EpisodeWords & DurationWords & NumberWords = {
  locale: 'de',
  title: {
    episodeCode: (s, e) => `S${s}:F${e}`,
    specialCode: (e) => `Special ${e}`,
    seasonNumber: (n) => `Staffel ${n}`,
    specials: 'Specials',
    runtime: (m) => `${m} Min.`,
    minutesLeft: (m) => `Noch ${m} Min.`,
  },
  player: { bitrate: (m) => `${m} Mbit/s` },
}

const MINUTE = 60 * 10_000_000

describe('episode codes', () => {
  it.each([
    [1, 3, 'S1:F3'],
    [12, 100, 'S12:F100'],
    [0, 2, 'Special 2'],
  ])('season %i, episode %i is %s', (s, e, code) => expect(episodeCode({ ParentIndexNumber: s, IndexNumber: e }, de)).toBe(code))

  it('has none without both numbers', () => {
    expect(episodeCode({ ParentIndexNumber: 1 }, de)).toBeUndefined()
  })

  it('labels episodes only', () => {
    expect(episodeLabel({ Type: 'Episode', ParentIndexNumber: 1, IndexNumber: 3, Name: 'Pilot' }, de)).toBe('S1:F3 · Pilot')
    expect(episodeLabel({ Type: 'Movie', Name: 'Heat' }, de)).toBeUndefined()
    // A right-to-left name, isolated, so the code and the separator keep their places.
    expect(episodeLabel({ Type: 'Episode', ParentIndexNumber: 1, IndexNumber: 3, Name: 'الحلقة 2' }, de)).toBe('S1:F3 · \u2068الحلقة 2\u2069')
  })

  it("puts an episode's label under a card's title, and anything else's year", () => {
    expect(cardLine({ Type: 'Episode', ParentIndexNumber: 1, IndexNumber: 3, Name: 'Pilot', ProductionYear: 2008 }, de)).toBe('S1:F3 · Pilot')
    expect(cardLine({ Type: 'Movie', Name: 'Heat', ProductionYear: 1995 }, de)).toBe('1995')
    expect(cardLine({ Type: 'Series', Name: 'Undated' }, de)).toBeUndefined()
  })
})

describe('season names', () => {
  it.each([
    [{ IndexNumber: 3, Name: 'Season 3' }, 'Staffel 3'],
    [{ IndexNumber: 3, Name: '' }, 'Staffel 3'],
    [{ IndexNumber: 4, Name: 'The Final Season' }, 'The Final Season'],
    [{ IndexNumber: 0, Name: 'Specials' }, 'Specials'],
    [{ IndexNumber: 0, Name: 'OVAs' }, 'OVAs'],
  ])('%o is %s', (season, name) => expect(seasonName(season, de)).toBe(name))
})

describe('time left', () => {
  const item = (minutes: number, at: number): BaseItemDto => ({ RunTimeTicks: minutes * MINUTE, UserData: { PlaybackPositionTicks: at * MINUTE } }) as BaseItemDto
  it('rounds down to a minute really left', () => {
    expect(minutesLeft(item(45, 6.5))).toBe(38)
    expect(timeLeft(item(45, 6.5), de)).toBe('Noch 38 Min.')
  })
  it('says nothing under a minute, or before it started', () => {
    expect(minutesLeft(item(45, 44.5))).toBeUndefined()
    expect(minutesLeft(item(45, 0))).toBeUndefined()
  })
})

describe('numbers', () => {
  it('writes bitrates with a decimal only below 10', () => {
    expect(bitrate(8_400_000, de)).toBe('8,4 Mbit/s')
    expect(bitrate(24_300_000, de)).toBe('24 Mbit/s')
  })
  it('reads FSK and US ratings', () => {
    expect(fsk('FSK-12')).toBe(12)
    expect(fsk('PG-13')).toBe(12)
    expect(fsk('XYZ')).toBeUndefined()
  })
  it('writes a clock', () => {
    expect(clock(65_000)).toBe('1:05')
    expect(clock(3_723_000)).toBe('1:02:03')
  })
})

describe('a date from the server', () => {
  it('reads seven decimals as milliseconds', () => {
    expect(parseServerDate('2026-11-30T20:00:00.1234567Z')).toBe(Date.UTC(2026, 10, 30, 20, 0, 0, 123))
    expect(parseServerDate('2026-11-30T20:00:00Z')).toBe(Date.UTC(2026, 10, 30, 20))
  })
  it('is NaN for none', () => {
    expect(parseServerDate(undefined)).toBeNaN()
    expect(parseServerDate('')).toBeNaN()
  })
})

describe('a title’s facts', () => {
  const { de: words } = coreWords
  it('gives a film its year, FSK age, runtime and score', () => {
    const film = { Type: 'Movie', ProductionYear: 2001, OfficialRating: 'PG-13', RunTimeTicks: 125 * 60 * 10_000_000, CommunityRating: 7.25 } as BaseItemDto
    expect(titleFacts(film, words)).toEqual({ year: '2001', fsk: 12, officialRating: undefined, length: '125 Min.', score: '7,3' })
  })
  it('gives a show its seasons, and a rating with no FSK age as it is', () => {
    const show = { Type: 'Series', OfficialRating: 'NR', ChildCount: 1 } as BaseItemDto
    expect(titleFacts(show, words)).toEqual({ year: undefined, fsk: undefined, officialRating: 'NR', length: '1 Staffel', score: undefined })
    expect(titleFacts({ ...show, ChildCount: 3 }, coreWords.en).length).toBe('3 seasons')
  })
  it('says FSK 0 too', () => expect(titleFacts({ OfficialRating: 'FSK-0' }, words).fsk).toBe(0))
})

describe('the Play button', () => {
  const started = { UserData: { PlaybackPositionTicks: 5 * MINUTE } } as BaseItemDto
  const fresh = { UserData: { PlaybackPositionTicks: 0 } } as BaseItemDto

  it('resumes what was left part-way, and plays the rest', () => {
    expect(playLabel(started, coreWords.de)).toBe('Fortsetzen')
    expect(playLabel(fresh, coreWords.de)).toBe('Abspielen')
    expect(playLabel(undefined, coreWords.en)).toBe('Play')
  })

  it('says the episode with a code', () => {
    expect(playLabel(started, coreWords.de, { code: 'S2:F5' })).toBe('S2:F5 fortsetzen')
    expect(playLabel(fresh, coreWords.en, { code: 'S3:E1' })).toBe('Play S3:E1')
  })
})

describe('a name joined with other words', () => {
  it('isolates a right-to-left one', () => {
    expect(isolated('שלום!')).toBe('\u2068שלום!\u2069')
    expect(isolated('ون بيس 2')).toBe('\u2068ون بيس 2\u2069')
  })
  it('leaves any other as it is', () => {
    expect(isolated('Pilot')).toBe('Pilot')
    expect(isolated('進撃の巨人')).toBe('進撃の巨人')
    expect(isolated('2001')).toBe('2001')
  })
})
