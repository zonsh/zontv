import { describe, expect, it } from 'vitest'
import { pictureAt } from './pictures.ts'

const id = 'a'.repeat(32)
const tag = 'b'.repeat(32)

describe('pictureAt', () => {
  it('knows the addresses the apps ask for', () => {
    expect(pictureAt(`/Items/${id}/Images/Primary?maxWidth=320&tag=${tag}&quality=85&format=Webp`)).toEqual({ item: id, kind: 'Primary', index: 0, tag, width: 320, quality: 85 })
    expect(pictureAt(`/Items/${id}/Images/Backdrop?maxWidth=1920&tag=${tag}&quality=85&imageIndex=2&format=Webp`)).toMatchObject({ kind: 'Backdrop', index: 2, width: 1920 })
    expect(pictureAt(`/items/${id}/images/logo?maxwidth=640&tag=${tag}&quality=85&format=webp`)).toMatchObject({ kind: 'Logo' })
  })

  it('leaves everything else to Jellyfin', () => {
    const others = [
      `/Items/${id}/Images/Primary?maxWidth=320&quality=85&format=Webp`,
      `/Items/${id}/Images/Primary?maxWidth=321&tag=${tag}&quality=85&format=Webp`,
      `/Items/${id}/Images/Primary?maxWidth=16000&tag=${tag}&quality=85&format=Webp`,
      `/Items/${id}/Images/Primary?maxWidth=-160&tag=${tag}&quality=85&format=Webp`,
      `/Items/${id}/Images/Primary?maxWidth=320&tag=${tag}&quality=84&format=Webp`,
      `/Items/${id}/Images/Primary?maxWidth=320&tag=${tag}&quality=85&format=Webp&blur=9`,
      `/Items/${id}/Images/Primary?maxWidth=320&tag=../../x&quality=85&format=Webp`,
      `/Items/${id}/Images/Banner?maxWidth=320&tag=${tag}&quality=85&format=Webp`,
      `/Items/${id}/Images`,
      `/Items/../Images/Primary?maxWidth=320&tag=${tag}&quality=85&format=Webp`,
    ]
    for (const url of others) expect(pictureAt(url), url).toBeUndefined()
  })
})
