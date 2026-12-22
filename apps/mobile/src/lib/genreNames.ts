import type { BaseItemDto } from '@jellyfin/sdk/lib/generated-client/models'
import { canonicalGenre } from '@zontv/core'
import { useWords } from './words'

/** A title's genres in the viewer's language, the first few. */
export function useGenreNames(item: BaseItemDto, most = 3): { name: string; label: string }[] {
  const t = useWords()
  return [...new Set((item.Genres ?? []).map(canonicalGenre))].slice(0, most).map((name) => ({ name, label: t.genres[name] ?? name }))
}
