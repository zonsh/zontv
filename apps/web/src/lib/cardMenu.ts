import type { BaseItemDto } from '@jellyfin/sdk/lib/generated-client/models'
import { createContext, useContext, useRef, type MouseEvent, type PointerEvent } from 'react'

/** As long as a finger rests on a card before its menu opens, and how far it may drift meanwhile. */
const LONG_PRESS_MS = 500
const DRIFT_PX = 10

export interface CardMenuTarget {
  item: BaseItemDto
  inContinue?: boolean
  /** Where it opens, in the viewport. */
  x: number
  y: number
  /** Opened by a long press of a finger. */
  touch?: boolean
  /** The card it was opened on, which has the focus back when it closes. */
  card: HTMLElement
}

/** Opens the page's one card menu (components/CardMenu). */
export const OpenCardMenu = createContext<((target: CardMenuTarget) => void) | null>(null)

/**
 * What a card needs to open the shared menu: a right click, the context-menu key or Shift+F10
 * (both arrive as a contextmenu event on the focused card), or a long press of a finger.
 */
export function useCardMenu(item: BaseItemDto, inContinue?: boolean) {
  const show = useContext(OpenCardMenu)
  const press = useRef<{ timer?: number; x: number; y: number; opened: boolean }>(undefined)

  const cancel = () => {
    if (press.current) clearTimeout(press.current.timer)
  }
  const open = (card: HTMLElement, x: number, y: number, touch = false) => {
    if (press.current) press.current.opened = true
    show?.({ item, inContinue, x, y, card, touch })
  }

  return {
    onContextMenu: (e: MouseEvent<HTMLElement>) => {
      if (!show) return
      e.preventDefault()
      // A finger's long press opened it already (Android also sends this event for one).
      if (press.current?.opened) return
      cancel()
      const card = e.currentTarget
      const rect = card.getBoundingClientRect()
      const { clientX: x, clientY: y } = e
      // From the keyboard the event has no pointer, and some browsers put it at 0, 0: the menu
      // then opens under the card's start corner.
      const keyboard =
        (e.nativeEvent as globalThis.PointerEvent).pointerType === '' || x < rect.left - 1 || x > rect.right + 1 || y < rect.top - 1 || y > rect.bottom + 1
      open(card, keyboard ? rect.left : x, keyboard ? rect.bottom : y, (e.nativeEvent as globalThis.PointerEvent).pointerType === 'touch')
    },
    onPointerDown: (e: PointerEvent<HTMLElement>) => {
      cancel()
      press.current = undefined
      if (e.pointerType !== 'touch' || !show) return
      const card = e.currentTarget
      const { clientX: x, clientY: y } = e
      press.current = { x, y, opened: false, timer: window.setTimeout(() => open(card, x, y, true), LONG_PRESS_MS) }
    },
    onPointerMove: (e: PointerEvent<HTMLElement>) => {
      const p = press.current
      if (p && (Math.abs(e.clientX - p.x) > DRIFT_PX || Math.abs(e.clientY - p.y) > DRIFT_PX)) cancel()
    },
    onPointerUp: cancel,
    onPointerCancel: cancel,
    // The finger lifting after a long press is not a tap on the card.
    onClickCapture: (e: MouseEvent<HTMLElement>) => {
      if (!press.current?.opened) return
      e.preventDefault()
      e.stopPropagation()
      press.current = undefined
    },
  }
}
