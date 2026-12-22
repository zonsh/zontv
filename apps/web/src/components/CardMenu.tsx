import { useCallback, useMemo, useRef, useState, type ReactNode } from 'react'
import { OpenCardMenu, type CardMenuTarget } from '../lib/cardMenu'
import { lazyPart } from './LazyPart'

// The menu's code (and the requests behind it) comes with the first card that asks for it.
const { Part: TitleMenuAt } = lazyPart(() => import('./TitleActions').then((m) => m.TitleMenuAt))

/**
 * One menu for every card on the page, rather than one mounted per card (a Home has about 150):
 * it mounts the first time a card asks for it and is placed where that card was pressed.
 */
export function CardMenuHost({ children }: { children: ReactNode }) {
  const [target, setTarget] = useState<CardMenuTarget>()
  const [open, setOpen] = useState(false)
  // Opened by a finger still on the glass: lifting it is not a tap outside that closes it.
  const held = useRef(false)
  const show = useCallback((next: CardMenuTarget) => {
    setTarget(next)
    setOpen(true)
    if (!next.touch) return
    held.current = true
    const release = () => setTimeout(() => (held.current = false), 100)
    document.addEventListener('pointerup', release, { capture: true, once: true })
    document.addEventListener('pointercancel', release, { capture: true, once: true })
  }, [])
  const onOpenChange = useCallback((next: boolean, { reason }: { reason: string }) => {
    if (!next && held.current && reason === 'outside-press') return
    setOpen(next)
  }, [])
  const anchor = useMemo(
    () => target && { getBoundingClientRect: () => DOMRect.fromRect({ x: target.x, y: target.y, width: 0, height: 0 }) },
    [target],
  )
  return (
    <OpenCardMenu.Provider value={show}>
      {children}
      {target && (
        <TitleMenuAt
          item={target.item}
          inContinue={target.inContinue}
          play
          anchor={anchor}
          open={open}
          onOpenChange={onOpenChange}
          // Back to the card from the keyboard or a mouse; a finger had no focus to go back to.
          finalFocus={(type) => (type === 'touch' ? false : target.card.isConnected ? target.card : false)}
          onFail={() => setTarget(undefined)}
        />
      )}
    </OpenCardMenu.Provider>
  )
}
