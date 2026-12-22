import type { Api } from '@jellyfin/sdk'
import { ImageType, type BaseItemDto } from '@jellyfin/sdk/lib/generated-client/models'
import { idOf } from './ids'
import { itemImageUrl } from './imageUrls'

/**
 * Which of the server's pictures shows a title in each place, for both clients: the rules that
 * make the web look curated (a 16:9 thumb before a backdrop before an episode's still, the show's
 * art for an episode without its own), with the size to ask for and the blurhash to show while it
 * loads.
 */

/** Where a picture shows: a 16:9 card, a 2:3 poster, a full-width backdrop, a title's logo. */
export type ImageRole = 'landscape' | 'poster' | 'backdrop' | 'logo'

/** One of the server's pictures, by whose it is, its kind and its version. */
export interface ImageRef {
  itemId: string
  type: ImageType
  tag: string
}

const ref = (itemId: string | null | undefined, type: ImageType, tag: string | null | undefined): ImageRef | undefined =>
  itemId && tag ? { itemId, type, tag } : undefined

/** A backdrop: the title's own, else its show's. */
function backdropOf(item: BaseItemDto): ImageRef | undefined {
  if (item.BackdropImageTags?.length) return ref(idOf(item), ImageType.Backdrop, item.BackdropImageTags[0])
  if (item.ParentBackdropItemId && item.ParentBackdropImageTags?.length) return ref(item.ParentBackdropItemId, ImageType.Backdrop, item.ParentBackdropImageTags[0])
  return undefined
}

/** A poster: the title's own, else its show's. */
function posterOf(item: BaseItemDto): ImageRef | undefined {
  if (item.ImageTags?.Primary) return ref(idOf(item), ImageType.Primary, item.ImageTags.Primary)
  if (item.SeriesId && item.SeriesPrimaryImageTag) return ref(item.SeriesId, ImageType.Primary, item.SeriesPrimaryImageTag)
  return undefined
}

/** The picture for a title in a role, if it has one. */
export function imageFor(item: BaseItemDto, role: ImageRole): ImageRef | undefined {
  switch (role) {
    case 'landscape':
      // 16:9: the thumb, then the episode's still, then the show's thumb, then a backdrop, then the poster.
      if (item.ImageTags?.Thumb) return ref(idOf(item), ImageType.Thumb, item.ImageTags.Thumb)
      if (item.Type === 'Episode' && item.ImageTags?.Primary) return ref(idOf(item), ImageType.Primary, item.ImageTags.Primary)
      if (item.ParentThumbItemId && item.ParentThumbImageTag) return ref(item.ParentThumbItemId, ImageType.Thumb, item.ParentThumbImageTag)
      return backdropOf(item) ?? posterOf(item)
    case 'poster':
      return posterOf(item)
    case 'backdrop':
      return backdropOf(item)
    case 'logo':
      if (item.ImageTags?.Logo) return ref(idOf(item), ImageType.Logo, item.ImageTags.Logo)
      if (item.ParentLogoItemId && item.ParentLogoImageTag) return ref(item.ParentLogoItemId, ImageType.Logo, item.ParentLogoImageTag)
      return undefined
  }
}

/**
 * The picture kinds a list asks the server for, one of each: what the roles above can show. The
 * rest (every backdrop, the show's banners) and their blurhashes are a fifth to a third of a
 * list's answer, and nothing shows them.
 */
export const CARD_IMAGE_TYPES = { enableImageTypes: [ImageType.Primary, ImageType.Thumb, ImageType.Backdrop, ImageType.Logo], imageTypeLimit: 1 }

/** Widths asked for in steps, so the server's and the device's caches hold few sizes of each picture. */
const WIDTH_STEP = 160

/**
 * The width in pixels to ask for, for a picture shown `points` wide on a screen with this many
 * pixels per point (PixelRatio on a phone, devicePixelRatio in a browser): rounded up to a step.
 */
export function imageWidth(points: number, pixelRatio = 1): number {
  const pixels = Math.max(1, points * pixelRatio)
  return Math.ceil(pixels / WIDTH_STEP) * WIDTH_STEP
}

/** WebP quality: 85 can't be told from the original at card sizes, and is a third smaller than 100. */
export const IMAGE_QUALITY = 85

/**
 * The widest a hero's backdrop is asked for, in pixels, by both clients: wider than a 1080p
 * screen gains nothing under the hero's fade, and one width keeps the server's image cache to one
 * copy of each.
 */
export const HERO_MAX_WIDTH = 1920

/** A picture's address at a width: WebP (itemImageUrl's), at IMAGE_QUALITY. */
export function artworkUrl(api: Api, image: ImageRef, width: number): string {
  return itemImageUrl(api, image.itemId, image.type, { maxWidth: width, tag: image.tag, quality: IMAGE_QUALITY })
}

/** The blurhash the server sent for a picture, to show while it loads (no extra request). */
export function blurHashOf(item: BaseItemDto, image: ImageRef | undefined): string | undefined {
  if (!image) return undefined
  return item.ImageBlurHashes?.[image.type]?.[image.tag] ?? undefined
}
