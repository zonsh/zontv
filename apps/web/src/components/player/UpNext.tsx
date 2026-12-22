import { Button, Eyebrow } from '@zonsh/ui'
import { useEffect, useRef, useState } from 'react'
import { useT } from '../../i18n'

/** The countdown to the next episode where the server knows no credits (s). */
const UP_NEXT_SECONDS = 10

/** The end, where the server knows no credits: the next episode after a short countdown, as with credits. */
export function UpNext({ next, onPlay, onTimeUp, onCancel }: { next: string; onPlay: () => void; onTimeUp: () => void; onCancel: () => void }) {
  const t = useT()
  const [left, setLeft] = useState(UP_NEXT_SECONDS)
  const timeUp = useRef(onTimeUp)
  useEffect(() => {
    timeUp.current = onTimeUp
  })
  useEffect(() => {
    if (left <= 0) {
      timeUp.current()
      return
    }
    const timer = setTimeout(() => setLeft((s) => s - 1), 1000)
    return () => clearTimeout(timer)
  }, [left])

  return (
    <div className="flex size-full items-end justify-end p-6 sm:p-10">
      <div className="flex w-full max-w-sm flex-col gap-3 rounded-item material-menu p-4">
        {/* Said once as it appears; the countdown changes every second, and isn't read each time. */}
        <div role="status" className="flex flex-col gap-3">
          <Eyebrow>{t.player.upNext}</Eyebrow>
          <p className="text-15 text-foreground">{next}</p>
        </div>
        <p aria-hidden className="font-mono text-12 text-muted-foreground tabular-nums">
          {t.player.startsIn(Math.max(0, left))}
        </p>
        <div className="flex gap-2">
          {/* At the credits with a keyboard or a remote, Enter plays it, as in StillWatching. */}
          <Button size="sm" autoFocus onClick={onPlay}>
            {t.player.playNow}
          </Button>
          <Button size="sm" variant="ghost" onClick={onCancel}>
            {t.player.cancel}
          </Button>
        </div>
      </div>
    </div>
  )
}
