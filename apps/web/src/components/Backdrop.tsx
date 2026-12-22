import type { BaseItemDto } from '@jellyfin/sdk/lib/generated-client/models'
import { useState, type CSSProperties, type ReactNode } from 'react'
import { useHeroImage } from '../lib/queries'

/**
 * Cover art behind a hero. Rather than painting a scrim in --background (which can't match the
 * library's grained page ground and leaves a seam), the art itself fades with a mask: a short
 * fade under the header, the full picture down to two thirds, then into the ground; on the left,
 * where the title and text sit, it is dimmed rather than removed.
 */
const MASK: CSSProperties = {
  maskImage: [
    'linear-gradient(to bottom, rgb(0 0 0 / 0.25), black 18%, black 66%, transparent)',
    'linear-gradient(to right, rgb(0 0 0 / 0.12), rgb(0 0 0 / 0.2) 40%, black 80%)',
  ].join(', '),
  maskComposite: 'intersect',
}
/** Above the text rather than behind it: under the header, then whole, then into the ground. */
const STACKED_MASK: CSSProperties = {
  maskImage: 'linear-gradient(to bottom, rgb(0 0 0 / 0.25), black 34%, black 60%, transparent)',
}

/**
 * `stacked` puts the art above the text, whole and full width, instead of filling the space
 * behind it: on a phone held upright, a cover crop would keep only a narrow middle strip.
 */
export function Backdrop({ children, stacked }: { children: ReactNode; stacked?: boolean }) {
  return (
    <div aria-hidden className={stacked ? 'absolute inset-x-0 top-0 aspect-video' : 'absolute inset-0'} style={stacked ? STACKED_MASK : MASK}>
      {children}
    </div>
  )
}

/** A title's hero art (picked by shape, see pickHeroImage), faded in once it has loaded. */
export function HeroArt({ item, visible = true }: { item: BaseItemDto | undefined; visible?: boolean }) {
  const { data: src } = useHeroImage(item?.Id ?? undefined, item)
  const [loaded, setLoaded] = useState(false)
  if (!src) return null
  return (
    <img
      src={src}
      alt=""
      onLoad={() => setLoaded(true)}
      fetchPriority={visible ? 'high' : 'low'}
      // Decoded off the page's own thread: on a TV a hero's decoding took up to 90 ms, a stall.
      decoding="async"
      className={`absolute inset-0 size-full object-cover transition-opacity duration-1000 ease-(--ease) ${visible && loaded ? 'opacity-100' : 'opacity-0'}`}
    />
  )
}
