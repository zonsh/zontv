import { useCallback, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { cutTo, glideClass, markOver, NOWHERE, type Mark } from '../lib/glide'

/** The capsule's padding round its items, px (p-1.25 below). */
const INSET = 5
/** How long after a shape was sent somewhere it is still gliding there. */
const GLIDE_MS = 320

/** Which item a shape is on (none: fading), the last it was on, and since when. */
interface Shape {
  to: Element | null
  from: Element | null
  at: number
}

export interface CapsuleItem {
  key: string
  /** The name or picture: shown once in the capsule, and once in dark on the white shape. */
  face: ReactNode
  /** The item's size, the same in both layers, so each name lies exactly over itself. */
  size: string
  /** The link or button round the face. It is one the white shape goes to if it takes `data-glide`. */
  render: (className: string, face: ReactNode) => ReactNode
}

/**
 * The menu's glass capsule, as on the TV: the page you're on on a soft pill, and a white shape that
 * glides to what the mouse or the keyboard is on. The keyboard's focus is that shape; no ring.
 *
 * `rest` is for a finger, which points at nothing: the white shape then rests on the current page
 * and glides to the next one chosen.
 */
export function Capsule({ items, rest = false, className = '' }: { items: CapsuleItem[]; rest?: boolean; className?: string }) {
  const box = useRef<HTMLDivElement>(null)
  const pointed = useRef<Element | null>(null)
  const [hereNow] = useState<Shape>(() => ({ to: null, from: null, at: 0 }))
  const [litNow] = useState<Shape>(() => ({ to: null, from: null, at: 0 }))
  const [here, setHere] = useState(NOWHERE)
  const [lit, setLit] = useState(NOWHERE)

  const place = useCallback(() => {
    const el = box.current
    if (!el) return
    const current = el.querySelector('[aria-current="page"]')
    const focused = document.activeElement?.closest('[data-glide]')
    // A menu open from here keeps its button lit while the mouse or the focus is in the menu.
    const target =
      (pointed.current?.isConnected ? pointed.current : null) ??
      (focused?.matches(':focus-visible') && el.contains(focused) ? focused : null) ??
      el.querySelector('[data-glide][data-popup-open]') ??
      (rest ? current : null)
    setHere(follow(hereNow, current))
    setLit(follow(litNow, target))

    // Whatever the capsule does meanwhile (search opening in it), a shape stays on its name, also
    // while it fades; it glides only as it goes from one name to another.
    function follow(shape: Shape, to: Element | null) {
      const now = performance.now()
      if (to !== shape.to) Object.assign(shape, { to, from: to ?? shape.from, at: now })
      const glide = now - shape.at < GLIDE_MS
      return (was: Mark): Mark => {
        const at = markOver(shape.from, el!, was, was.shown && glide)
        return same(was, { ...at, shown: at.shown && !!to })
      }
    }
  }, [rest, hereNow, litNow])

  // After every render: a new page, search opened, another language.
  useLayoutEffect(place)
  useLayoutEffect(() => {
    const el = box.current
    if (!el) return
    const watch = new ResizeObserver(place)
    watch.observe(el)
    const menus = new MutationObserver(place)
    menus.observe(el, { subtree: true, attributeFilter: ['data-popup-open'] })
    const over = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return
      pointed.current = (e.target as Element).closest('[data-glide]')
      place()
    }
    const out = () => {
      pointed.current = null
      place()
    }
    const focused = () => {
      // The keyboard moved on from where the mouse was left.
      if (document.activeElement?.matches(':focus-visible')) pointed.current = null
      place()
    }
    // From one item to the next nothing has the focus for an instant: not a leaving, or the shape
    // would come in anew there rather than glide.
    const blurred = (e: FocusEvent) => {
      if (!(e.relatedTarget instanceof Node && el.contains(e.relatedTarget))) requestAnimationFrame(place)
    }
    el.addEventListener('pointerover', over)
    el.addEventListener('pointerleave', out)
    el.addEventListener('focusin', focused)
    el.addEventListener('focusout', blurred)
    return () => {
      watch.disconnect()
      menus.disconnect()
      el.removeEventListener('pointerover', over)
      el.removeEventListener('pointerleave', out)
      el.removeEventListener('focusin', focused)
      el.removeEventListener('focusout', blurred)
    }
  }, [place])

  const cell = (size: string) => `flex min-w-0 items-center justify-center whitespace-nowrap ${size}`
  return (
    <div ref={box} className={`nav-glass relative flex rounded-full p-1.25 text-15 font-medium ${className}`}>
      <span aria-hidden style={cutTo(here, INSET, 32)} className={`pointer-events-none absolute inset-0 bg-white/14 forced-colors:hidden ${glideClass(here)}`} />
      {items.map(({ key, face, size, render }) => (
        <Item key={key}>
          {render(
            `relative rounded-full text-foreground/80 outline-none transition-[scale] duration-(--duration) active:scale-95 aria-[current=page]:text-foreground forced-colors:focus-visible:outline-2 ${cell(size)}`,
            face,
          )}
        </Item>
      ))}
      <div aria-hidden style={cutTo(lit, INSET, 32)} className={`pointer-events-none absolute inset-0 flex bg-foreground p-1.25 text-background forced-colors:hidden ${glideClass(lit)}`}>
        {items.map(({ key, face, size }) => (
          <span key={key} className={cell(size)}>
            {face}
          </span>
        ))}
      </div>
    </div>
  )
}

const Item = ({ children }: { children: ReactNode }) => children

/** The mark as it was, where nothing changed: no render for a pointer moving within one name. */
function same<T extends object>(was: T, now: T): T {
  return (Object.keys(now) as (keyof T)[]).every((k) => was[k] === now[k]) ? was : now
}
