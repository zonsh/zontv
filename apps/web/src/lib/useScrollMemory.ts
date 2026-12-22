import { useEffect, type RefObject } from 'react'
import { useLocation, useNavigationType } from 'react-router'
import { storedJson, storeJson, tab } from './deviceStorage'

const STORE = 'zontv.scroll'
const ROWS = 'zontv.rows'
/** Pages and rows remembered at most: the oldest are forgotten first. */
const MAX_PAGES = 50
const MAX_ROWS = 300
/** A position is written once scrolling has rested this long (ms), not every frame of it. */
const SAVE_AFTER_MS = 150
/** Give up waiting for the page to fill in after this long. */
const PATIENCE_MS = 4000

// ZonTV puts the scroll position back itself: the browser would try before the page has its
// content, and land at the top.
if ('scrollRestoration' in history) history.scrollRestoration = 'manual'

// Kept per tab. Without storage, going back starts at the top, and a row at its beginning.
const positions = () => storedJson<Record<string, number>>(STORE, tab) ?? {}

/** A map with this entry last, and only the newest `max` kept. */
function withLatest(all: Record<string, number>, id: string, value: number, max: number) {
  const { [id]: _, ...others } = all
  return Object.fromEntries([...Object.entries(others).slice(-(max - 1)), [id, value]])
}

function remember(key: string, y: number) {
  storeJson(STORE, withLatest(positions(), key, y, MAX_PAGES), tab)
}

const rowPositions = () => storedJson<Record<string, number>>(ROWS, tab) ?? {}

function rememberRow(id: string, left: number) {
  storeJson(ROWS, withLatest(rowPositions(), id, left, MAX_ROWS), tab)
}

/**
 * Writes a scroll position once scrolling rests: the storage is read and written whole, too much
 * for every frame. The position is read as it scrolls (a row that's gone reads 0), and what's
 * still unwritten is written when the page is left or hidden. Returns what stops it.
 */
function saveWhenSettled(target: EventTarget, read: () => number, write: (value: number) => void): () => void {
  let pending: number | undefined
  let timer: ReturnType<typeof setTimeout> | undefined
  const flush = () => {
    clearTimeout(timer)
    if (pending === undefined) return
    const value = pending
    pending = undefined
    write(value)
  }
  const scrolled = () => {
    pending = read()
    clearTimeout(timer)
    timer = setTimeout(flush, SAVE_AFTER_MS)
  }
  target.addEventListener('scroll', scrolled, { passive: true })
  window.addEventListener('pagehide', flush)
  return () => {
    target.removeEventListener('scroll', scrolled)
    window.removeEventListener('pagehide', flush)
    flush()
  }
}

/**
 * A row's sideways position, kept with the page's history entry like the page's own scroll:
 * going back finds the row where it was left, once its items are there.
 */
export function useRowMemory(name: string, row: RefObject<HTMLElement | null>, ready: boolean) {
  const { key } = useLocation()
  const navigation = useNavigationType()
  const id = `${key} ${name}`

  useEffect(() => {
    const el = row.current
    if (!el || !ready) return
    if (navigation === 'POP') {
      const left = rowPositions()[id]
      if (left) el.scrollTo({ left, behavior: 'instant' })
    }
    return saveWhenSettled(
      el,
      () => el.scrollLeft,
      (left) => rememberRow(id, left),
    )
  }, [id, navigation, ready, row])
}

/**
 * Each page's scroll position, kept with its history entry: going back (from the player, say)
 * returns to it once the page has loaded far enough to get there; a new page starts at the top.
 */
export function useScrollMemory() {
  const { key } = useLocation()
  const navigation = useNavigationType()

  useEffect(
    () =>
      saveWhenSettled(
        window,
        () => window.scrollY,
        (y) => remember(key, y),
      ),
    [key],
  )

  useEffect(() => {
    // A replaced entry (a season picked, a search refined) is the same page: it stays put.
    if (navigation === 'REPLACE') {
      remember(key, window.scrollY)
      return
    }
    if (navigation === 'PUSH') {
      window.scrollTo(0, 0)
      return
    }

    const y = positions()[key]
    if (!y) return
    // The page fills in as its data arrives: scroll once it's tall enough, unless the person
    // scrolls first.
    const observer = new ResizeObserver(() => attempt())
    const stop = () => {
      observer.disconnect()
      clearTimeout(timer)
      window.removeEventListener('wheel', stop)
      window.removeEventListener('touchstart', stop)
      window.removeEventListener('keydown', stop)
    }
    const attempt = () => {
      if (document.documentElement.scrollHeight - window.innerHeight < y - 1) return
      window.scrollTo(0, y)
      stop()
    }
    const timer = setTimeout(stop, PATIENCE_MS)
    observer.observe(document.body)
    window.addEventListener('wheel', stop, { passive: true })
    window.addEventListener('touchstart', stop, { passive: true })
    window.addEventListener('keydown', stop)
    attempt()
    return stop
  }, [key, navigation])
}
