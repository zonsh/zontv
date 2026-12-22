import { BaseItemKind, ItemFields, MediaStreamType, type BaseItemDto } from '@jellyfin/sdk/lib/generated-client/models'
import { getLibraryApi } from '@jellyfin/sdk/lib/utils/api/library-api'
import { useQuery } from '@tanstack/react-query'
import { idOf, isGerman, isSpecial, keys } from '@zontv/core'
import { getApi, userId } from './session'

/**
 * The tag of a show with German audio. Jellyfin can't filter by an audio language, so a library
 * manager writes it (into a show's tvshow.nfo). Without such tags on a server, the
 * filter doesn't show.
 */
export const GERMAN_DUB_TAG = 'German Dub'

export const hasGermanDub = (item: BaseItemDto) => item.Type === 'Series' && !!item.Tags?.includes(GERMAN_DUB_TAG)

/** How many shows carry the tag: the filter is offered only when some do. */
export function useGermanDubCount(enabled: boolean) {
  return useQuery({
    queryKey: keys.germanDubCount(),
    enabled,
    staleTime: 10 * 60_000,
    queryFn: async () => {
      const { data } = await getLibraryApi(getApi()).getItems({
        userId: userId(),
        recursive: true,
        includeItemTypes: [BaseItemKind.Series],
        tags: [GERMAN_DUB_TAG],
        limit: 0,
        enableTotalRecordCount: true,
      })
      return data.TotalRecordCount ?? 0
    },
  })
}

/**
 * Of a tagged show, how many episodes have German audio, of how many (specials left out, as the
 * tag leaves them out): a dub of only some seasons says so. Every stream of every episode comes
 * along, megabytes for a long anime, and the answer changes only when episodes are added: so it's
 * asked once per change to the show (its key holds when media was last added), kept, and saved
 * with Home's rows for the next visit (homeCache).
 */
export function useGermanDubEpisodes(item: BaseItemDto) {
  return useQuery({
    queryKey: [...keys.germanDubEpisodes(item.Id), item.DateLastMediaAdded ?? item.DateCreated],
    enabled: hasGermanDub(item),
    staleTime: 'static',
    gcTime: 24 * 60 * 60_000,
    queryFn: async () => {
      const { data } = await getLibraryApi(getApi()).getItems({
        userId: userId(),
        parentId: idOf(item),
        recursive: true,
        includeItemTypes: [BaseItemKind.Episode],
        fields: [ItemFields.MediaStreams],
        enableImages: false,
        enableUserData: false,
      })
      const episodes = (data.Items ?? []).filter((e) => !isSpecial(e))
      const german = episodes.filter((e) =>
        e.MediaStreams?.some((s) => s.Type === MediaStreamType.Audio && isGerman(s.Language)),
      ).length
      return { german, total: episodes.length }
    },
  })
}
