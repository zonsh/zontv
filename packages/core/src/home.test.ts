import { describe, expect, it } from 'vitest'
import { forYou, genresOfTheDay, ofTheDay, readDiscover, watchedLast, type DiscoverFile } from './home'

const file: DiscoverFile = {
  version: 1,
  ids: ['a', 'b', 'c', 'd', 'e', 'f'],
  popular: { movie: [0, 1], series: [] },
  fresh: [],
  themes: { book: [], trueStory: [], gems: [], short: [] },
  franchises: [],
  // a is like c, d; b is like d, e; f is like a
  recs: { '0': [2, 3], '1': [3, 4], '5': [0] },
}
const tmdb = readDiscover(file)!

describe('forYou', () => {
  it('ranks what more of the watched titles point to first', () => {
    expect(forYou(tmdb, ['a', 'b'], [], [])[0]).toBe('d')
  })
  it('leaves out what was watched, is being watched or is on the list', () => {
    const ids = forYou(tmdb, ['a', 'b', 'f'], ['e'], ['c'])
    expect(ids).toEqual(['d'])
  })
  it('counts the list as a source too', () => {
    expect(forYou(tmdb, [], ['f'], [])).toEqual(['a'])
  })
})

describe('discovery file', () => {
  it('turns places into ids, and knows nothing of an unknown title', () => {
    expect(tmdb.popular.movie).toEqual(['a', 'b'])
    expect(tmdb.like('zzz')).toEqual([])
  })
  it('is none where nothing of the library is on TMDB', () => {
    expect(readDiscover({ ...file, ids: [], popular: { movie: [], series: [] }, recs: {} })).toBeNull()
  })
  it('refuses a version it does not know', () => {
    expect(readDiscover({ ...file, version: 2 } as unknown as DiscoverFile)).toBeNull()
  })
})

describe('of the day', () => {
  const day = 86_400_000
  it('stays the same all day and changes the next', () => {
    expect(ofTheDay([1, 2, 3], 0, 5 * day + 10)).toBe(ofTheDay([1, 2, 3], 0, 5 * day + day - 1))
    expect(ofTheDay([1, 2, 3], 0, 5 * day)).not.toBe(ofTheDay([1, 2, 3], 0, 6 * day))
  })
  it('picks distinct genres', () => {
    const genres = Array.from({ length: 15 }, (_, i) => ({ name: `g${i}`, variants: [`g${i}`], movies: i, shows: 0 }))
    const picked = genresOfTheDay(genres, 3 * day)
    expect(new Set(picked).size).toBe(picked.length)
    expect(picked.length).toBe(4)
  })
})

describe('watchedLast', () => {
  it('takes one per show, the last two', () => {
    const items = [
      { Id: 'e1', SeriesId: 's1', SeriesName: 'Show', Name: 'Ep 1' },
      { Id: 'e2', SeriesId: 's1', SeriesName: 'Show', Name: 'Ep 2' },
      { Id: 'm', Name: 'Film' },
      { Id: 'x', Name: 'Third' },
    ]
    expect(watchedLast(items)).toEqual([
      { id: 's1', name: 'Show' },
      { id: 'm', name: 'Film' },
    ])
  })
})
