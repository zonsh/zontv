import { Button } from '@zonsh/ui'
import { VolumeHighIcon, VolumeOffIcon } from 'licht-icons/react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useT } from '../i18n'
import { routed } from '../lib/atHome'
import { useInView, useOnePreview } from '../lib/onePreview'
import { previewUrl, usePreviewIds, usePreviewSound } from '../lib/previews'

/** How long the picture fades into the clip and back. */
const FADE_MS = 700

/** Moving pictures only for those who haven't asked for less motion or to save data. */
const calm = () =>
  window.matchMedia('(prefers-reduced-motion: reduce)').matches || !!(navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData

interface Props {
  /** The title (film or show) whose clip it is. */
  itemId: string | undefined
  /** How long the title has to be rested on before it plays. */
  delay?: number
  /** Whether it may play now (the title is the one in view, the pointer on it). */
  active?: boolean
  /** Sound never, whatever is chosen. */
  silent?: boolean
  /** Sound always, whatever is chosen (the TV, where there's no button for it). */
  loud?: boolean
  onPlaying?: (playing: boolean) => void
  className?: string
}

/**
 * Netflix's preview: rested on a while, a title's picture fades into half a minute of it, muted
 * unless sound was turned on (PreviewSound), and back into the picture when it's over. It stops
 * while it's scrolled out of sight and while another clip plays (onePreview.ts), and goes on after.
 * Nothing where the title has no clip.
 */
export function Preview({ itemId, delay = 1500, active = true, silent = false, loud = false, onPlaying, className }: Props) {
  const { data: ids } = usePreviewIds()
  const [chosen] = usePreviewSound()
  const sound = loud || chosen
  const has = !!itemId && !!ids?.has(itemId)
  const [started, setStarted] = useState(false)
  const [shown, setShown] = useState(false)
  const [over, setOver] = useState(false)
  const video = useRef<HTMLVideoElement>(null)
  const frame = useRef<HTMLSpanElement>(null)
  const inView = useInView(frame, has)
  const plays = useOnePreview(started && inView && !over)
  // Waited for only in sight; once it has started, out of sight it just stops.
  const ready = inView || started
  const playing = useRef(onPlaying)
  useEffect(() => {
    playing.current = onPlaying
  })

  useEffect(() => {
    if (!has || !active || !ready || over || calm()) return
    const timer = setTimeout(() => setStarted(true), delay)
    return () => {
      clearTimeout(timer)
      setStarted(false)
      setShown(false)
    }
  }, [has, active, ready, over, delay])
  useEffect(() => playing.current?.(shown), [shown])
  useEffect(() => () => playing.current?.(false), [])
  useEffect(() => {
    const v = video.current
    if (!v) return
    if (!plays) return v.pause()
    v.muted = silent || !sound
    // A browser that won't start it with sound (nothing pressed on the page yet) starts it muted.
    v.play().catch((error: unknown) => {
      // Stopped again before it began (another clip took over) is no refusal.
      if (v.muted || !(error instanceof DOMException) || error.name !== 'NotAllowedError') return
      v.muted = true
      void v.play().catch(() => undefined)
    })
  }, [sound, silent, plays])

  // By the way it takes as it starts; one that changes meanwhile doesn't start the clip anew.
  const src = useMemo(() => (started && itemId ? routed(previewUrl(itemId, ids?.get(itemId))) : undefined), [started, itemId, ids])

  if (!has) return null
  return (
    <>
      <span ref={frame} aria-hidden className="pointer-events-none absolute inset-0" />
      {started && (
        <video
          ref={video}
          src={src}
          muted={silent || !sound}
          playsInline
          disablePictureInPicture
          onPlaying={() => setShown(true)}
          onError={() => setOver(true)}
          onEnded={() => {
            setShown(false)
            setTimeout(() => setOver(true), FADE_MS)
          }}
          className={`absolute inset-0 size-full object-cover transition-opacity ease-(--ease) ${shown ? 'opacity-100' : 'opacity-0'} ${className ?? ''}`}
          style={{ transitionDuration: `${FADE_MS}ms` }}
        />
      )}
    </>
  )
}

/** The preview's sound on or off, shown while one plays; the choice stays on this device. */
export function PreviewSound({ visible, className }: { visible: boolean; className?: string }) {
  const t = useT()
  const [sound, setSound] = usePreviewSound()
  const label = sound ? t.title.soundOff : t.title.soundOn
  return (
    <Button
      variant="secondary"
      size="icon"
      onClick={() => setSound(!sound)}
      aria-label={label}
      title={label}
      aria-pressed={sound}
      tabIndex={visible ? undefined : -1}
      className={`rounded-full transition-opacity duration-500 ${visible ? 'opacity-100' : 'pointer-events-none opacity-0'} ${className ?? ''}`}
    >
      {sound ? <VolumeHighIcon /> : <VolumeOffIcon />}
    </Button>
  )
}
