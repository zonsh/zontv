import type { BaseItemDto, UserConfiguration, UserDto } from '@jellyfin/sdk/lib/generated-client/models'
import { getUserApi } from '@jellyfin/sdk/lib/utils/api/user-api'
import { getUserDataApi } from '@jellyfin/sdk/lib/utils/api/user-data-api'
import type { Viewer } from './episodes'
import { idOf } from './ids'
import { prefChanges, writeProfilePrefs } from './profilePrefs'

/** What a viewer changes about a title or their profile, for the native apps. */

/** A title on the viewer's list or off it: Jellyfin's favourites. */
export async function setFavourite({ api, userId }: Viewer, item: BaseItemDto, favourite: boolean): Promise<void> {
  const request = { itemId: idOf(item), userId }
  await (favourite ? getUserDataApi(api).markFavoriteItem(request) : getUserDataApi(api).unmarkFavoriteItem(request))
}

/** A title (a film, an episode, a whole season or show) as seen or not, on every device. */
export async function setWatched({ api, userId }: Viewer, item: BaseItemDto, watched: boolean): Promise<void> {
  const request = { itemId: idOf(item), userId }
  await (watched ? getUserDataApi(api).markPlayedItem(request) : getUserDataApi(api).markUnplayedItem(request))
}

/**
 * Out of "Continue watching": a title started is set back to its beginning; a show's next episode
 * stays away until another episode of it is watched.
 */
export async function removeFromContinue(viewer: Viewer, item: BaseItemDto): Promise<void> {
  if (item.UserData?.PlaybackPositionTicks) {
    await getUserDataApi(viewer.api).updateItemUserData({ itemId: idOf(item), userId: viewer.userId, updateUserItemDataDto: { PlaybackPositionTicks: 0 } })
  }
  if (item.Type === 'Episode' && item.SeriesId) await writeProfilePrefs(viewer, prefChanges.hide(item.SeriesId))
}

/**
 * The profile with some of its Jellyfin settings changed, and how to save it. The server takes the
 * settings whole: without the rest of them, the rest would be reset.
 */
export function changedConfiguration(me: UserDto | undefined, change: Partial<UserConfiguration>): { me: UserDto; save: (viewer: Viewer) => Promise<void> } {
  if (!me?.Configuration) throw new Error('settings not loaded')
  const userConfiguration = { ...me.Configuration, ...change }
  return {
    me: { ...me, Configuration: userConfiguration },
    save: async ({ api, userId }) => {
      await getUserApi(api).updateUserConfiguration({ userId, userConfiguration })
    },
  }
}
