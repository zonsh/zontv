import type { BaseItemDto } from '@jellyfin/sdk/lib/generated-client/models'
import { episodeCode, playLabel } from '@zontv/core'
import type { Attach } from '../lib/focus'
import { useFirstEpisode, useNextUp } from '../lib/library'
import { useGo, watchParams } from '../lib/navigation'
import { useWords } from '../lib/words'
import { Button } from './Button'

/**
 * Play, saying what it plays, with Start over beside it for something half seen. A show starts
 * where it's being watched, else at its first episode; until that's known it waits, or a quick
 * press would start the wrong one.
 */
export function PlayButtons({ item, first, preferred }: { item: BaseItemDto; first?: Attach; preferred?: boolean }) {
  const t = useWords()
  const go = useGo()
  const series = item.Type === 'Series' ? (item.Id ?? undefined) : undefined
  const next = useNextUp(series)
  const needsFirst = !!series && !next.isPending && !next.data
  const opening = useFirstEpisode(series, needsFirst)
  const target = series ? (next.data ?? opening.data ?? undefined) : item
  const waiting = !!series && !target && (next.isPending || (needsFirst && opening.isPending))
  const code = series && target ? episodeCode(target, t) : undefined
  const failed = !!series && !target && opening.isError
  const label = failed ? t.errors.retry : !waiting && !target ? t.title.noEpisodes : playLabel(target, t, { code })
  const press = () => {
    if (target) go.navigate('Watch', watchParams(target))
    else if (failed) void Promise.all([next.refetch(), opening.refetch()])
  }
  return (
    <>
      <Button ref={first} icon={failed ? 'refresh-ccw' : 'play'} label={label} loading={waiting} disabled={!waiting && !target && !failed} onPress={press} preferred={preferred} />
      {!!target?.UserData?.PlaybackPositionTicks && <Button icon="skip-back" label={t.title.startOver} onPress={() => go.navigate('Watch', watchParams(target, 0))} />}
    </>
  )
}
