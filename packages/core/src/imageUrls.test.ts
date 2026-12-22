import type { Api } from '@jellyfin/sdk'
import { describe, expect, it } from 'vitest'
import { itemImageUrl, signedUrl, userImageUrl } from './imageUrls'

const api = { basePath: 'https://tv.example/jellyfin' } as Api

describe('picture addresses', () => {
  it('names the title, kind, size and version, as WebP', () => {
    expect(itemImageUrl(api, 'abc', 'Backdrop', { maxWidth: 1920, tag: 't1', quality: 90, imageIndex: 2 })).toBe(
      'https://tv.example/jellyfin/Items/abc/Images/Backdrop?maxWidth=1920&tag=t1&quality=90&imageIndex=2&format=Webp',
    )
    expect(itemImageUrl(api, 'abc', 'Primary', { maxWidth: 400, tag: undefined })).toBe('https://tv.example/jellyfin/Items/abc/Images/Primary?maxWidth=400&format=Webp')
  })

  it("adds a profile picture's version, as WebP, and has none without an id", () => {
    expect(userImageUrl(api, { Id: 'u1', PrimaryImageTag: 'p' }, { maxWidth: 256, quality: 90 })).toBe(
      'https://tv.example/jellyfin/Users/u1/Images/Primary?maxWidth=256&quality=90&tag=p&format=Webp',
    )
    expect(userImageUrl(api, {}, {})).toBeUndefined()
  })
})

describe('signed addresses', () => {
  const signed = { basePath: 'https://tv.example/jellyfin', accessToken: 'a&b' }
  it('carries the key once, encoded, after the parameters, beside a query of its own', () => {
    expect(signedUrl(signed, '/Videos/v/Trickplay/320/0.jpg', { mediaSourceId: 's', none: undefined })).toBe(
      'https://tv.example/jellyfin/Videos/v/Trickplay/320/0.jpg?mediaSourceId=s&ApiKey=a%26b',
    )
    expect(signedUrl(signed, '/Attachments/1?x=y')).toBe('https://tv.example/jellyfin/Attachments/1?x=y&ApiKey=a%26b')
  })
})
