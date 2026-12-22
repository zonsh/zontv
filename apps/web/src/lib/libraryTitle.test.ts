import { describe, expect, it } from 'vitest'
import { languageName, libraryKind } from './libraryTitle'

describe('libraryKind', () => {
  it.each([
    ['Filme', 'movies', { kind: 'movies' }],
    ['Filme English', 'movies', { kind: 'movies', language: 'en' }],
    ['Serien', 'tvshows', { kind: 'shows' }],
    ['Serien English', 'tvshows', { kind: 'shows', language: 'en' }],
    ['Anime Serien', 'tvshows', { kind: 'anime' }],
    ['Movies (Deutsch)', 'movies', { kind: 'movies', language: 'de' }],
    ['Anime', 'movies', { kind: 'anime' }],
  ])('%s (%s)', (Name, CollectionType, kind) => {
    expect(libraryKind({ Name, CollectionType: CollectionType as 'movies' })).toEqual(kind)
  })

  it('keeps a name with words of its own', () => {
    expect(libraryKind({ Name: 'Kinderfilme', CollectionType: 'movies' })).toBeUndefined()
    expect(libraryKind({ Name: 'Filme 4K', CollectionType: 'movies' })).toBeUndefined()
    expect(libraryKind({ Name: 'Musik', CollectionType: 'music' })).toBeUndefined()
  })
})

describe('languageName', () => {
  it('names the language in the interface language', () => {
    expect(languageName('en', 'de')).toBe('Englisch')
    expect(languageName('en', 'en')).toBe('English')
  })
})
