import type { BaseItemDto } from '@jellyfin/sdk/lib/generated-client/models'
import { episodeCode, playLabel } from '@zontv/core'
import { useFirstEpisode, useSeriesNextUp } from './library'
import type { Words } from './words'

/**
 * What a title's Play starts, and how it says so: the film itself, or for a show the episode it's
 * being watched at, else its first. Until that's known it waits, or a quick tap would start the
 * wrong one; when neither came, `failed` says so and `retry` asks both again.
 */
export function usePlayTarget(item: BaseItemDto | undefined, t: Words) {
  const series = item?.Type === 'Series' ? (item.Id ?? undefined) : undefined
  const next = useSeriesNextUp(series)
  const needsFirst = !!series && !next.isPending && !next.data
  const first = useFirstEpisode(series, needsFirst)
  const target = series ? (next.data ?? first.data ?? undefined) : item
  const waiting = !!series && !target && (next.isPending || (needsFirst && first.isPending))
  const failed = !!series && !target && first.isError
  return {
    target,
    waiting,
    failed,
    nextUp: { pending: next.isPending, data: next.data },
    label: failed ? t.errors.retry : !waiting && !target && series ? t.title.noEpisodes : playLabel(target, t, { code: series && target ? episodeCode(target, t) : undefined }),
    retry: () => void Promise.all([next.refetch(), first.refetch()]),
  }
}
