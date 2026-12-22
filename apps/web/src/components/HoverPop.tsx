import type { BaseItemDto } from '@jellyfin/sdk/lib/generated-client/models'
import { Button } from '@zonsh/ui'
import { ChevronDownIcon } from 'licht-icons/react'
import { useEffect, useState, type CSSProperties } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate } from 'react-router'
import { useT } from '../i18n'
import { displayTitle } from '../lib/format'
import { landscapeImage } from '../lib/images'
import { titlePath } from '../lib/routes'
import { Meta } from './Meta'
import { PlayButton } from './PlayButton'
import { Preview, PreviewSound } from './Preview'

/** The panel's width against the poster's: Netflix's, a good deal wider than the card it grows from. */
const GROW = 2
const MIN_WIDTH = 340
const MARGIN = 16

/** Where the panel stands: over the poster's middle, inside the window. */
function place(anchor: DOMRect): CSSProperties {
  const width = Math.max(MIN_WIDTH, anchor.width * GROW)
  const height = (width * 9) / 16 + 150
  const left = Math.min(Math.max(MARGIN, anchor.left + anchor.width / 2 - width / 2), window.innerWidth - width - MARGIN)
  const top = Math.min(Math.max(MARGIN + 64, anchor.top + anchor.height / 2 - height / 2), window.innerHeight - height - MARGIN)
  return { left, top, width }
}

/**
 * A portrait card's Netflix moment: rested on, a landscape panel grows out of it with the title's
 * picture, which turns into its clip, and Play and More below. It goes when the pointer leaves
 * it or the page scrolls.
 */
export function HoverPop({ item, anchor, onEnter, onLeave, onClose }: { item: BaseItemDto; anchor: HTMLElement; onEnter: () => void; onLeave: () => void; onClose: () => void }) {
  const t = useT()
  const navigate = useNavigate()
  // Measured once, as it opens.
  const [style] = useState<CSSProperties>(() => place(anchor.getBoundingClientRect()))
  const [grown, setGrown] = useState(false)
  const [previewing, setPreviewing] = useState(false)
  const art = landscapeImage(item, 800)

  useEffect(() => {
    const id = requestAnimationFrame(() => setGrown(true))
    window.addEventListener('scroll', onClose, { passive: true, capture: true })
    return () => {
      cancelAnimationFrame(id)
      window.removeEventListener('scroll', onClose, { capture: true })
    }
  }, [onClose])

  return createPortal(
    <div
      onPointerEnter={onEnter}
      onPointerLeave={onLeave}
      className={`fixed z-40 overflow-hidden rounded-card bg-[#181818] shadow-2xl shadow-black/70 transition-[opacity,transform] duration-300 ease-(--ease) ${grown ? 'scale-100 opacity-100' : 'scale-75 opacity-0'}`}
      style={style}
    >
      <button type="button" tabIndex={-1} aria-label={displayTitle(item)} onClick={() => navigate(titlePath(item.Id))} className="relative block aspect-video w-full cursor-pointer bg-muted">
        {art && <img src={art} alt="" className="absolute inset-0 size-full object-cover" />}
        <Preview itemId={item.Id ?? undefined} delay={700} onPlaying={setPreviewing} />
      </button>
      <PreviewSound visible={previewing} className="absolute top-3 right-3 size-9" />
      <div className="space-y-3 p-4">
        <div className="flex items-center gap-2">
          <PlayButton item={item} size="default" />
          <Button variant="secondary" size="icon" className="ml-auto rounded-full" aria-label={t.title.moreInfo} title={t.title.moreInfo} onClick={() => navigate(titlePath(item.Id))}>
            <ChevronDownIcon />
          </Button>
        </div>
        <p dir="auto" className="truncate text-15 font-semibold">
          {displayTitle(item)}
        </p>
        <Meta item={item} compact />
      </div>
    </div>,
    document.body,
  )
}
