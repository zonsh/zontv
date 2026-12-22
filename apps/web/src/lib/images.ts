import type { BaseItemDto, ImageInfo } from '@jellyfin/sdk/lib/generated-client/models'
import { ImageType } from '@jellyfin/sdk/lib/generated-client/models'
import { artworkUrl, IMAGE_QUALITY, imageFor, itemImageUrl, type ImageRole } from '@zontv/core'
import { getApi } from './session'

/**
 * A title's picture for a role, by core's choice (shared with the app), as core asks for it:
 * WebP at core's quality, which can't be told apart at these sizes and is smaller, and the same
 * address (and so the same cache entry) in every browser.
 */
function url(item: BaseItemDto, role: ImageRole, maxWidth: number): string | undefined {
  const image = imageFor(item, role)
  return image && artworkUrl(getApi(), image, maxWidth)
}

/**
 * An episode's still in a list (the title page's, the player's, search's): one width everywhere,
 * so a still already seen comes from the browser's cache.
 */
export const EPISODE_STILL_WIDTH = 400

/** 16:9 artwork: thumb, then backdrop, then the episode still. */
export function landscapeImage(item: BaseItemDto, maxWidth: number): string | undefined {
  return url(item, 'landscape', maxWidth)
}

export function backdropImage(item: BaseItemDto, maxWidth: number): string | undefined {
  return url(item, 'backdrop', maxWidth)
}

export function posterImage(item: BaseItemDto, maxWidth: number): string | undefined {
  return url(item, 'poster', maxWidth)
}

/** How wide a title's logo is asked for: one size wherever it shows (the hero, the title page). */
const LOGO_WIDTH = 800

/** Title treatment (clear logo), falling back to the parent series' logo. */
export function logoImage(item: BaseItemDto): string | undefined {
  return url(item, 'logo', LOGO_WIDTH)
}

/** Wider than this is a banner, whatever the server calls it. */
const BANNER_RATIO = 2.5
/** Enough pixels to read an image's shape, and small enough to cost nothing. */
const PROBE_WIDTH = 48
/** Shapes measured at once: the first usually fits, and the second is ready if it doesn't. */
const PROBES_AT_ONCE = 2

/** An image's real width over height, from a tiny copy (the server's recorded sizes can be stale). */
function measureRatio(url: string): Promise<number | undefined> {
  return new Promise((resolve) => {
    const img = new Image()
    img.onload = () => resolve(img.naturalHeight ? img.naturalWidth / img.naturalHeight : undefined)
    img.onerror = () => resolve(undefined)
    img.src = url
  })
}

/**
 * The art for a hero, chosen by shape rather than by label: a widescreen backdrop, else the
 * 16:9 thumb, else whatever backdrop there is. Libraries do label banners as backdrops (the
 * AniList plugin saves AniList's banner as one), and Jellyfin keeps recorded sizes from before a
 * file was replaced, so each candidate's shape is measured from a 48px copy.
 */
export async function pickHeroImage(itemId: string, infos: ImageInfo[], maxWidth: number): Promise<string | undefined> {
  const api = getApi()
  const url = (i: ImageInfo, width: number) =>
    itemImageUrl(api, itemId, i.ImageType!, { maxWidth: width, tag: i.ImageTag ?? undefined, imageIndex: i.ImageIndex ?? undefined, quality: IMAGE_QUALITY })
  const candidates = infos.filter((i) => i.ImageType === ImageType.Backdrop || i.ImageType === ImageType.Thumb)
  // Measured in order of preference, two at a time, stopping at the first that fits: the first
  // backdrop, usually. Each probe is the server's first resize of a large original, so a title
  // with twenty backdrops doesn't have them all made at once.
  const preferred = [...candidates.filter((i) => i.ImageType === ImageType.Backdrop), ...candidates.filter((i) => i.ImageType === ImageType.Thumb)]
  for (let at = 0; at < preferred.length; at += PROBES_AT_ONCE) {
    const batch = preferred.slice(at, at + PROBES_AT_ONCE)
    const ratios = await Promise.all(batch.map((i) => measureRatio(url(i, PROBE_WIDTH))))
    const fits = batch.find((_, n) => ratios[n] != null && ratios[n] <= BANNER_RATIO)
    if (fits) return url(fits, maxWidth)
  }
  const fallback = candidates.find((i) => i.ImageType === ImageType.Backdrop)
  return fallback && url(fallback, maxWidth)
}
