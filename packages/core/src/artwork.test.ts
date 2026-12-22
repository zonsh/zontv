import type { Api } from '@jellyfin/sdk'
import type { BaseItemDto } from '@jellyfin/sdk/lib/generated-client/models'
import { describe, expect, it } from 'vitest'
import { artworkUrl, blurHashOf, imageFor, imageWidth } from './artwork'

const api = { basePath: 'https://tv.example/jellyfin' } as Api

const episode: BaseItemDto = {
  Id: 'ep',
  Type: 'Episode',
  SeriesId: 'show',
  ImageTags: { Primary: 'still' },
  SeriesPrimaryImageTag: 'poster',
  ParentThumbItemId: 'show',
  ParentThumbImageTag: 'thumb',
  ParentBackdropItemId: 'show',
  ParentBackdropImageTags: ['bd'],
  ParentLogoItemId: 'show',
  ParentLogoImageTag: 'logo',
  ImageBlurHashes: { Primary: { still: 'LEHV6nWB2yk8' } },
}
const film: BaseItemDto = { Id: 'film', Type: 'Movie', ImageTags: { Primary: 'p', Thumb: 't', Logo: 'l' }, BackdropImageTags: ['b0', 'b1'] }
const bare: BaseItemDto = { Id: 'bare', Type: 'Movie', BackdropImageTags: ['b0'] }

describe('the picture for each place', () => {
  it.each([
    [episode, 'landscape', { itemId: 'ep', type: 'Primary', tag: 'still' }],
    // An episode's poster is its own still, as on the web; the show's where it has none.
    [episode, 'poster', { itemId: 'ep', type: 'Primary', tag: 'still' }],
    [{ ...episode, ImageTags: {} }, 'poster', { itemId: 'show', type: 'Primary', tag: 'poster' }],
    [episode, 'backdrop', { itemId: 'show', type: 'Backdrop', tag: 'bd' }],
    [episode, 'logo', { itemId: 'show', type: 'Logo', tag: 'logo' }],
    [film, 'landscape', { itemId: 'film', type: 'Thumb', tag: 't' }],
    [film, 'backdrop', { itemId: 'film', type: 'Backdrop', tag: 'b0' }],
    [bare, 'landscape', { itemId: 'bare', type: 'Backdrop', tag: 'b0' }],
    [bare, 'poster', undefined],
  ] as const)('%#: %s', (item, role, image) => expect(imageFor(item, role)).toEqual(image))

  it('falls back to the show’s thumb for an episode without a still', () => {
    expect(imageFor({ ...episode, ImageTags: {} }, 'landscape')).toEqual({ itemId: 'show', type: 'Thumb', tag: 'thumb' })
  })
})

describe('the size and address', () => {
  it.each([
    [240, 3, 800],
    [120, 3, 480],
    [120, 2, 320],
    [100, 1, 160],
  ])('%i points at %ix: %i px', (points, ratio, width) => expect(imageWidth(points, ratio)).toBe(width))

  it('asks for WebP at 85', () => {
    const image = imageFor(film, 'poster')!
    expect(artworkUrl(api, image, 480)).toBe('https://tv.example/jellyfin/Items/film/Images/Primary?maxWidth=480&tag=p&quality=85&format=Webp')
  })

  it('finds the blurhash for the picture chosen', () => {
    expect(blurHashOf(episode, imageFor(episode, 'landscape'))).toBe('LEHV6nWB2yk8')
    expect(blurHashOf(episode, imageFor(episode, 'backdrop'))).toBeUndefined()
  })
})
