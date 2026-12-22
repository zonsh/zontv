import type { BaseItemDto } from '@jellyfin/sdk/lib/generated-client/models'
import { describe, expect, it } from 'vitest'
import { continueRow, continueWatching, follows, lastWatchedByShow } from './continueWatching'
import { fakeApi, listParam } from './fakeApi'

const episode = (Id: string, SeriesId: string, season: number, index: number, played?: string): BaseItemDto => ({
  Id,
  SeriesId,
  Type: 'Episode',
  ParentIndexNumber: season,
  IndexNumber: index,
  UserData: { LastPlayedDate: played, Played: !!played } as BaseItemDto['UserData'],
})

describe('continue watching', () => {
  const lastA = episode('a5', 'A', 1, 5, '2026-11-30T20:00:00Z')
  const lastB = episode('b2', 'B', 1, 2, '2026-11-29T20:00:00Z')
  const lastOf = lastWatchedByShow([lastA, episode('a4', 'A', 1, 4, '2026-11-28T20:00:00Z'), lastB])

  it('knows each show’s last episode, and the very next one', () => {
    expect([...lastOf.keys()]).toEqual(['A', 'B'])
    expect(lastOf.get('A')?.Id).toBe('a5')
    expect(follows(episode('a6', 'A', 1, 6), lastA)).toBe(true)
    expect(follows(episode('a7', 'A', 1, 7), lastA)).toBe(false)
  })

  it('puts the most recently watched first, one per show, a title in progress over the next episode', () => {
    const film = { Id: 'film', Type: 'Movie', UserData: { LastPlayedDate: '2026-11-29T22:00:00Z' } } as BaseItemDto
    const resumedB = { ...episode('b3', 'B', 1, 3), UserData: { LastPlayedDate: '2026-11-29T20:00:00Z' } } as BaseItemDto
    const row = continueRow({
      resume: [film, resumedB],
      nextUp: [episode('c1', 'C', 1, 1)],
      after: new Map([['A', episode('a6', 'A', 1, 6)], ['B', episode('b3', 'B', 1, 3)]]),
      lastOf,
      hidden: new Map(),
    })
    expect(row.map((i) => i.Id)).toEqual(['a6', 'film', 'b3', 'c1'])
  })

  it('leaves out a show taken out, until it’s watched again after that', () => {
    const input = { resume: [], nextUp: [], after: new Map([['A', episode('a6', 'A', 1, 6)]]), lastOf }
    expect(continueRow({ ...input, hidden: new Map([['A', '2026-12-01T00:00:00Z']]) })).toEqual([])
    expect(continueRow({ ...input, hidden: new Map([['A', '2026-11-30T00:00:00Z']]) }).map((i) => i.Id)).toEqual(['a6'])
  })
})

describe('asking for the row', () => {
  it('asks for only the pictures a card shows, the lean episodes’ cards included', async () => {
    const last = episode('a5', 'A', 1, 5, '2026-11-30T20:00:00Z')
    const { api, asked } = fakeApi(({ path, params }) => {
      if (path.endsWith('/DisplayPreferences/zontv')) return { CustomPrefs: {} }
      if (path === '/Items' && params.get('filters') === 'IsPlayed') return { Items: [last] }
      // The episode after the last watched one, found lean, then asked for as a card.
      if (path === '/Shows/A/Episodes') return { Items: [last, episode('a6', 'A', 1, 7)] }
      if (path === '/Items' && params.has('ids')) return { Items: [{ ...episode('a6', 'A', 1, 7), Name: 'card' }] }
      return { Items: [] }
    })
    const row = await continueWatching({ api, userId: 'me' })
    expect(row.map((i) => [i.Id, i.Name])).toEqual([['a6', 'card']])

    const cards = asked.filter((a) => a.path === '/UserItems/Resume' || a.path === '/Shows/NextUp' || a.params.has('ids'))
    expect(cards).toHaveLength(3)
    for (const { params } of cards) {
      expect(listParam(params, 'enableImageTypes')).toEqual(['Primary', 'Thumb', 'Backdrop', 'Logo'])
      expect(params.get('imageTypeLimit')).toBe('1')
    }
    // The lean look itself, and the played list, ask for no pictures at all.
    for (const { params } of asked.filter((a) => a.path === '/Shows/A/Episodes' || a.params.get('filters') === 'IsPlayed')) expect(params.get('enableImages')).toBe('false')
  })
})
