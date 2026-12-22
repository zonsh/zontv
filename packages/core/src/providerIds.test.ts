import { describe, expect, it } from 'vitest'
import { providerIds } from './providerIds'

describe('an id typed into Identify', () => {
  it.each([
    ['tt0111161', { Imdb: 'tt0111161' }],
    ['TT0111161', { Imdb: 'tt0111161' }],
    ['543753', { Tmdb: '543753' }],
    ['tvdb:81189', { Tvdb: '81189' }],
    ['anilist: 105334', { AniList: '105334' }],
    ['TMDB:85991', { Tmdb: '85991' }],
    ['kitsu:42', { kitsu: '42' }],
    ['  ', {}],
    [undefined, {}],
  ])('%s', (typed, ids) => expect(providerIds(typed)).toEqual(ids))
})
