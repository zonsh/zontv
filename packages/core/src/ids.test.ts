import { describe, expect, it } from 'vitest'
import { titlePage } from './ids'

describe('a title’s page', () => {
  it('is its own, for anything but an episode', () => {
    expect(titlePage({ Id: 'movie', Type: 'Movie' })).toEqual({ id: 'movie' })
    expect(titlePage({ Id: 'show', Type: 'Series' })).toEqual({ id: 'show' })
  })

  it('is the show’s for an episode, open at its season', () => {
    expect(titlePage({ Id: 'e1', Type: 'Episode', SeriesId: 'show', SeasonId: 's2' })).toEqual({ id: 'show', season: 's2' })
    expect(titlePage({ Id: 'e1', Type: 'Episode', SeriesId: 'show' })).toEqual({ id: 'show' })
  })

  it('is the episode’s own where the server doesn’t say its show', () => {
    expect(titlePage({ Id: 'e1', Type: 'Episode' })).toEqual({ id: 'e1' })
  })
})
