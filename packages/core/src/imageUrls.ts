import type { Api } from '@jellyfin/sdk'
import type { ImageInfo, ImageType, UserDto } from '@jellyfin/sdk/lib/generated-client/models'

/**
 * The server's addresses: its pictures, addressed and handled here rather than through the SDK's
 * ImageApi (that class, 50 KB, would ship with the first page just to build these addresses), and
 * the signed ones a player or a plain fetch reads without a header of its own.
 */

type Params = Record<string, string | number | undefined>

function address(api: Pick<Api, 'basePath'>, path: string, params: Params): string {
  // Joined by hand: React Native's URLSearchParams is incomplete.
  const search = Object.entries(params)
    .flatMap(([k, v]) => (v === undefined ? [] : [`${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`]))
    .join('&')
  return `${api.basePath}${path}${search ? `${path.includes('?') ? '&' : '?'}${search}` : ''}`
}

/**
 * An address on the server that carries the sign-in itself, for what reads it without a header
 * of ours: a video element, a trickplay still, a font, a socket. One spelling of the key
 * (ApiKey), encoded, last; `path` may have a query of its own.
 */
export function signedUrl(api: Pick<Api, 'basePath' | 'accessToken'>, path: string, params: Params = {}): string {
  return address(api, path, { ...params, ApiKey: api.accessToken })
}

/**
 * A title's picture of a kind, as WebP (both clients show it, and it's smaller): `imageIndex`
 * picks among several backdrops.
 */
export function itemImageUrl(api: Api, itemId: string, type: ImageType, params: { maxWidth?: number; tag?: string; quality?: number; imageIndex?: number }): string {
  return address(api, `/Items/${itemId}/Images/${type}`, { ...params, format: 'Webp' })
}

/** A profile's picture (nothing when it has none), as WebP: a phone's photo is megabytes as it was uploaded. */
export function userImageUrl(api: Api, user: UserDto, params: { maxWidth?: number; quality?: number }): string | undefined {
  if (!user.Id) return undefined
  return address(api, `/Users/${user.Id}/Images/Primary`, { ...params, tag: user.PrimaryImageTag ?? undefined, format: 'Webp' })
}

const signedIn = (api: Api) => ({ headers: { Authorization: api.authorizationHeader } })

/** Every picture the server keeps for a title, with its kind and place. */
export async function itemImageInfos(api: Api, itemId: string): Promise<ImageInfo[]> {
  return (await api.axiosInstance.get<ImageInfo[]>(`${api.basePath}/Items/${itemId}/Images`, signedIn(api))).data
}

/** Moves one of a title's pictures of a kind (a backdrop, say) to another place among them. */
export async function moveItemImage(api: Api, itemId: string, type: ImageType, from: number, to: number): Promise<void> {
  await api.axiosInstance.post(`${api.basePath}/Items/${itemId}/Images/${type}/${from}/Index`, null, { params: { newIndex: to }, ...signedIn(api) })
}

/** Removes a profile's picture. */
export async function deleteUserImage(api: Api, userId: string): Promise<void> {
  await api.axiosInstance.delete(`${api.basePath}/UserImage`, { params: { userId }, ...signedIn(api) })
}
