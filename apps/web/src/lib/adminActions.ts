import type { BaseItemDto, RemoteImageInfo, RemoteSearchResult } from '@jellyfin/sdk/lib/generated-client/models'
import { ImageType } from '@jellyfin/sdk/lib/generated-client/models'
import { getLibraryApi } from '@jellyfin/sdk/lib/utils/api/library-api'
import { getLibraryStructureApi } from '@jellyfin/sdk/lib/utils/api/library-structure-api'
import { getItemLookupApi } from '@jellyfin/sdk/lib/utils/api/item-lookup-api'
import { getRemoteImageApi } from '@jellyfin/sdk/lib/utils/api/remote-image-api'
import { idOf, itemImageInfos, moveItemImage, providerIds } from '@zontv/core'
import { getApi, userId } from './session'

/*
 * What only an admin does to a title, from the Identify and Artwork dialogs (loaded with them).
 * These wait on the server's online sources, and identifying waits for the whole refresh that
 * follows, so they get longer deadlines than the session's 30 seconds: a show with hundreds of
 * episodes takes minutes, and timing out would say it failed while the server goes on with it.
 */

/** The sources' searches (TMDB, fanart…), slow on a bad day. */
const SOURCES_TIMEOUT_MS = 60_000
/** Identifying: the server answers once the title's full refresh is done. */
const IDENTIFY_TIMEOUT_MS = 5 * 60_000

/** What a film's lookup finds: name, year, poster and which TMDB/IMDb entry it is. */
export type Identification = RemoteSearchResult

/**
 * Whether the title's library looks anything up online: one filled only from files beside the
 * videos (a library another tool writes) has no source to search.
 */
export async function librarySearches(item: BaseItemDto): Promise<boolean> {
  const api = getApi()
  const [ancestors, folders] = await Promise.all([
    getLibraryApi(api).getAncestors({ itemId: idOf(item), userId: userId() }),
    getLibraryStructureApi(api).getVirtualFolders(),
  ])
  const ids = new Set(ancestors.data.map((a) => a.Id))
  const library = folders.data.find((f) => f.ItemId && ids.has(f.ItemId))
  const options = library?.LibraryOptions?.TypeOptions?.find((o) => o.Type === item.Type)
  // Not known: the search says for itself what it finds.
  return !options || !!options.MetadataFetchers?.length
}

/** The films or shows the server's sources know by this name and year, or by this id. */
export async function findTitle(item: BaseItemDto, query: { name: string; year?: number; id?: string }): Promise<Identification[]> {
  const lookup = getItemLookupApi(getApi())
  const SearchInfo = { Name: query.name.trim(), Year: query.year, ProviderIds: providerIds(query.id) }
  const { data } =
    item.Type === 'Series'
      ? await lookup.getSeriesRemoteSearchResults({ seriesInfoRemoteSearchQuery: { ItemId: idOf(item), SearchInfo } }, { timeout: SOURCES_TIMEOUT_MS })
      : await lookup.getMovieRemoteSearchResults({ movieInfoRemoteSearchQuery: { ItemId: idOf(item), SearchInfo } }, { timeout: SOURCES_TIMEOUT_MS })
  return data
}

/** The title becomes that film or show: its information and pictures replaced with the found one's. */
export async function identifyAs(item: BaseItemDto, result: Identification): Promise<void> {
  await getItemLookupApi(getApi()).applySearchCriteria({ itemId: idOf(item), remoteSearchResult: result, replaceAllImages: true }, { timeout: IDENTIFY_TIMEOUT_MS })
}

/** The artwork that can be chosen: poster, background, the wide card picture (thumb), the title's logo. */
export type ArtworkType = typeof ImageType.Primary | typeof ImageType.Backdrop | typeof ImageType.Thumb | typeof ImageType.Logo

/** The pictures of this kind the server's sources (TMDB, fanart…) have for the title, in every language. */
export async function findArtwork(item: BaseItemDto, type: ArtworkType): Promise<RemoteImageInfo[]> {
  const find = async (kind: ArtworkType) =>
    (await getRemoteImageApi(getApi()).getRemoteImages({ itemId: idOf(item), type: kind, includeAllLanguages: true }, { timeout: SOURCES_TIMEOUT_MS })).data.Images ?? []
  // Few films have thumbs of their own at the sources: any background can serve as one, after them.
  const images = type === ImageType.Thumb ? (await Promise.all([find(ImageType.Thumb), find(ImageType.Backdrop)])).flat() : await find(type)
  // Sources can list the same picture twice.
  const seen = new Set<string>()
  return images.filter((image) => !!image.Url && !seen.has(image.Url) && !!seen.add(image.Url))
}

/**
 * The title's poster, logo or (first, the one shown) background becomes this picture. The server
 * keeps it; a new background goes after the others, so it's moved to the front.
 */
export async function chooseArtwork(item: BaseItemDto, image: RemoteImageInfo, type: ArtworkType): Promise<void> {
  await getRemoteImageApi(getApi()).downloadRemoteImage({ itemId: idOf(item), type, imageUrl: image.Url! }, { timeout: SOURCES_TIMEOUT_MS })
  if (type !== ImageType.Backdrop) return
  const data = await itemImageInfos(getApi(), idOf(item))
  const last = Math.max(...data.filter((i) => i.ImageType === ImageType.Backdrop).map((i) => i.ImageIndex ?? 0))
  if (last > 0) await moveItemImage(getApi(), idOf(item), type, last, 0)
}
