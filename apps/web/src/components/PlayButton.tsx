import type { BaseItemDto } from '@jellyfin/sdk/lib/generated-client/models'
import { Button, Spinner } from '@zonsh/ui'
import { playLabel } from '@zontv/core'
import { PlayIcon } from 'licht-icons/react'
import { useT } from '../i18n'
import { episodeCode } from '../lib/format'
import { usePlay } from '../lib/play'
import { useSeriesNextUp } from '../lib/queries'

/** The one primary action wherever a title is shown. */
export function PlayButton({ item, size = 'lg' }: { item: BaseItemDto; size?: 'default' | 'lg' }) {
  const t = useT()
  const { play, busy, label: plain } = usePlay(item)
  // A show says which episode it starts: "S2:F5 fortsetzen", "S3:F1 abspielen".
  const next = useSeriesNextUp(item.Type === 'Series' ? (item.Id ?? undefined) : undefined).data
  const code = next ? episodeCode(next, t) : undefined
  const label = code ? playLabel(next, t, { code }) : plain

  // Loaded only now: the measuring (and the server's playback client with it) stays out of the
  // first load of every page with a Play button. Only a head start: if its code doesn't come (a
  // blip, or a release since this tab opened), the player measures for itself, so nothing's said.
  const prepare = () =>
    void import('../lib/bandwidth')
      .then((m) => m.maxStreamingBitrate())
      .catch(() => undefined)

  return (
    // About to be pressed: the connection is measured meanwhile, so the player needn't.
    <Button size={size} onClick={play} onPointerEnter={prepare} onPointerDown={prepare} onFocus={prepare} aria-busy={busy} className="relative">
      <span className={`flex items-center gap-2 ${busy ? 'invisible' : ''}`}>
        {/* Filled, as every player's Play is. */}
        <PlayIcon className="fill-current" />
        {label}
      </span>
      {busy && <Spinner label={t.title.startingPlayback} className="absolute" />}
    </Button>
  )
}
