import type { BaseItemDto } from '@jellyfin/sdk/lib/generated-client/models'
import { MetadataRefreshMode } from '@jellyfin/sdk/lib/generated-client/models'
import { getLibraryApi } from '@jellyfin/sdk/lib/utils/api/library-api'
import { getUserDataApi } from '@jellyfin/sdk/lib/utils/api/user-data-api'
import { idOf } from '@zontv/core'
import { hideFromContinue } from './profile'
import { getApi, useSession, userId } from './session'

/** A title (a film, an episode, a whole season or show) as seen or not, on every device. */
export async function setWatched(item: BaseItemDto, watched: boolean): Promise<void> {
  const api = getUserDataApi(getApi())
  const request = { itemId: idOf(item), userId: userId() }
  await (watched ? api.markPlayedItem(request) : api.markUnplayedItem(request))
}

export async function setFavourite(item: BaseItemDto, favourite: boolean): Promise<void> {
  const api = getUserDataApi(getApi())
  const request = { itemId: idOf(item), userId: userId() }
  await (favourite ? api.markFavoriteItem(request) : api.unmarkFavoriteItem(request))
}

/**
 * Out of "Continue watching": a title started is set back to its beginning (unwatched, as before);
 * a show's next episode stays away until another episode of it is watched.
 */
export async function removeFromContinue(item: BaseItemDto): Promise<void> {
  if (item.UserData?.PlaybackPositionTicks) {
    await getUserDataApi(getApi()).updateItemUserData({
      itemId: idOf(item),
      userId: userId(),
      updateUserItemDataDto: { PlaybackPositionTicks: 0 },
    })
  }
  if (item.Type === 'Episode' && item.SeriesId) await hideFromContinue(item.SeriesId)
}

// Identifying a title and choosing its artwork, an admin's alone, are in adminActions.ts: their
// requests load with those dialogs, not with every page.

/** Asks the server to look the title up again: new information and pictures, nothing replaced by force. */
export async function refreshMetadata(item: BaseItemDto): Promise<void> {
  await getLibraryApi(getApi()).refreshItem({
    itemId: idOf(item),
    metadataRefreshMode: MetadataRefreshMode.Default,
    imageRefreshMode: MetadataRefreshMode.Default,
    replaceAllMetadata: false,
    replaceAllImages: false,
  })
}

/** The title's page in Jellyfin's own web app, where an admin edits it (it asks for its own sign-in). */
export function jellyfinPage(item: BaseItemDto): string | undefined {
  const server = useSession.getState().session?.serverUrl
  return server && item.Id ? `${server}/web/#/details?id=${item.Id}` : undefined
}
