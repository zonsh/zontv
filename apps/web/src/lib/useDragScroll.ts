import { useCallback, type RefObject } from 'react'

/** How far the mouse moves before a press becomes a drag, not a click. */
const DRAG_PX = 6
/** How far a flick carries on, in ms of its speed at release; a row's width at most. */
const GLIDE_MS = 200
/** Moves older than this at release don't count toward its speed: a held mouse is let go still. */
const SPEED_WINDOW_MS = 80
/** How long the row takes to come to rest on its card. */
const SETTLE_MS = 380

/**
 * A row scrolls sideways under a dragged mouse, as it does under a finger: it follows the
 * pointer, glides on with the speed it was let go at, and settles on a card. A drag never opens
 * the card it started on. Touch and pens keep the browser's own scrolling.
 *
 * Returns the row's ref (a row can mount later than its component, once its items arrive); `ref`
 * is kept pointing at the row too.
 */
export function useDragScroll<T extends HTMLElement>(ref: RefObject<T | null>) {
  return useCallback((el: T | null) => {
    ref.current = el
    if (!el) return
    let press: { x: number; left: number } | undefined
    let dragging = false
    // The last moves, for the speed at release.
    let trail: { x: number; t: number }[] = []
    let settling = 0

    // Snapping stays off until the row has come to rest on a card itself: switched back on any
    // earlier, it jumps there.
    const settle = (to: number) => {
      const from = el.scrollLeft
      const start = performance.now()
      const step = (now: number) => {
        const done = Math.min((now - start) / SETTLE_MS, 1)
        el.scrollLeft = from + (to - from) * (1 - (1 - done) ** 3)
        if (done < 1) settling = requestAnimationFrame(step)
        else el.style.scrollSnapType = ''
      }
      settling = requestAnimationFrame(step)
    }
    // Where a card starts, the one nearest `left`; the row's end, past its last card's start.
    const nearestCard = (left: number) => {
      const padding = parseFloat(getComputedStyle(el).scrollPaddingLeft) || 0
      const end = el.scrollWidth - el.clientWidth
      const stops = [...el.children].map((c) => Math.min((c as HTMLElement).offsetLeft - padding, end))
      return stops.reduce((best, stop) => (Math.abs(stop - left) < Math.abs(best - left) ? stop : best), 0)
    }

    const down = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse' || e.button !== 0) return
      cancelAnimationFrame(settling)
      press = { x: e.clientX, left: el.scrollLeft }
      dragging = false
      trail = [{ x: e.clientX, t: e.timeStamp }]
    }
    const move = (e: PointerEvent) => {
      if (!press) return
      const dx = e.clientX - press.x
      if (!dragging) {
        if (Math.abs(dx) < DRAG_PX) return
        dragging = true
        el.setPointerCapture(e.pointerId)
        // Snapping would pull the row back to a card on every move.
        el.style.scrollSnapType = 'none'
        el.style.cursor = 'grabbing'
        el.style.userSelect = 'none'
      }
      el.scrollLeft = press.left - dx
      trail.push({ x: e.clientX, t: e.timeStamp })
      trail = trail.filter((p) => e.timeStamp - p.t < SPEED_WINDOW_MS)
    }
    const up = (e: PointerEvent) => {
      if (!press) return
      press = undefined
      if (!dragging) return
      el.style.cursor = ''
      el.style.userSelect = ''
      const recent = trail.filter((p) => e.timeStamp - p.t < SPEED_WINDOW_MS)
      const first = recent[0]
      const last = recent[recent.length - 1]
      const speed = first && last && last.t > first.t ? (last.x - first.x) / (last.t - first.t) : 0
      const glide = Math.max(-el.clientWidth, Math.min(el.clientWidth, -speed * GLIDE_MS))
      settle(nearestCard(el.scrollLeft + glide))
    }
    // The click that ends a drag lands on a card; it isn't one.
    const click = (e: MouseEvent) => {
      if (!dragging) return
      dragging = false
      e.preventDefault()
      e.stopPropagation()
    }
    // Links and pictures would be picked up instead (a ghost of the poster follows the mouse).
    const dragStart = (e: DragEvent) => e.preventDefault()

    el.addEventListener('pointerdown', down)
    el.addEventListener('pointermove', move)
    el.addEventListener('pointerup', up)
    el.addEventListener('pointercancel', up)
    el.addEventListener('click', click, true)
    el.addEventListener('dragstart', dragStart)
    return () => {
      cancelAnimationFrame(settling)
      el.removeEventListener('pointerdown', down)
      el.removeEventListener('pointermove', move)
      el.removeEventListener('pointerup', up)
      el.removeEventListener('pointercancel', up)
      el.removeEventListener('click', click, true)
      el.removeEventListener('dragstart', dragStart)
      ref.current = null
    }
  }, [ref])
}
