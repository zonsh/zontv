import { BaseItemKind } from '@jellyfin/sdk/lib/generated-client/models'
import { getLibraryApi } from '@jellyfin/sdk/lib/utils/api/library-api'
import { useQueries } from '@tanstack/react-query'
import { useMemo } from 'react'
import { keys } from '@zontv/core'
import { libraryKind } from './libraryTitle'
import { useLibraries } from './queries'
import { getApi, userId } from './session'

/**
 * The language of each title kept in a library of its own language ("Serien English"), by id: a
 * title that is in the library twice, as the German and the English version, says which is which
 * wherever both show (search). Titles of the main libraries aren't in it.
 */
export function useTitleLanguages(): Map<string, string> {
  const libraries = useLibraries().data ?? []
  const tagged = libraries.flatMap((library) => {
    const language = libraryKind(library)?.language
    return language && library.Id ? [{ id: library.Id, language }] : []
  })
  const lists = useQueries({
    queries: tagged.map(({ id }) => ({
      queryKey: keys.libraryIds(id),
      staleTime: 30 * 60_000,
      queryFn: async () => {
        const { data } = await getLibraryApi(getApi()).getItems({
          userId: userId(),
          parentId: id,
          recursive: true,
          includeItemTypes: [BaseItemKind.Movie, BaseItemKind.Series],
          enableImages: false,
          enableUserData: false,
        })
        return (data.Items ?? []).flatMap((item) => (item.Id ? [item.Id] : []))
      },
    })),
  })
  const ready = lists.map((l) => l.dataUpdatedAt).join()
  return useMemo(() => {
    const byId = new Map<string, string>()
    lists.forEach((list, i) => list.data?.forEach((id) => byId.set(id, tagged[i]!.language)))
    return byId
    // The lists' answers are what change it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready])
}
