import type { BaseItemDto } from '@jellyfin/sdk/lib/generated-client/models'
import { Button } from '@zonsh/ui'
import { playLabel } from '@zontv/core'
import { PlayIcon } from 'licht-icons/react'
import { useT } from '../i18n'
import { episodeCode } from '../lib/format'
import { usePlay } from '../lib/play'
import { useSeriesNextUp } from '../lib/queries'

/** Play, saying what it plays: "S2:F5 fortsetzen" for a show. */
export function PlayTitle({ item, buttonRef }: { item: BaseItemDto; buttonRef: React.RefObject<HTMLButtonElement | null> }) {
  const t = useT()
  const { play, busy, label: plain } = usePlay(item)
  const next = useSeriesNextUp(item.Type === 'Series' ? (item.Id ?? undefined) : undefined).data
  const code = next ? episodeCode(next, t) : undefined
  const label = code ? playLabel(next, t, { code }) : plain
  return (
    <Button ref={buttonRef} size="lg" data-tv-focus data-tv-default onClick={play} loading={busy} loadingLabel={t.title.startingPlayback}>
      <PlayIcon className="fill-current" />
      {label}
    </Button>
  )
}

