import { useEffect, useLayoutEffect, useState } from 'react'
import { useLocation } from 'react-router'
import { useSession } from '../lib/session'
import { inTvApp } from './detect'

/**
 * Moving with a TV remote: the arrow keys go to the nearest thing on screen in their direction,
 * OK presses it, Back goes back. Everything that can take the focus says so with `data-tv-focus`;
 * the DOM's own focus is used throughout, so OK on a button or link is the browser's own click,
 * and a screen reader follows along.
 *
 * Groups (`data-tv-group`) shape the movement where nearest-on-screen alone would feel random:
 * - `row`: Left and Right step through its items in order (a row of cards, wider than the screen);
 *   Up and Down leave it. `column` is the same upright.
 * - `data-tv-remember`: coming back into the group lands where it was left, not on whatever is
 *   nearest: down into a row returns to the card last looked at there.
 * - `data-tv-return`: leaving the group goes back to where the focus came from (the menu
 *   along the top gives the focus back to the page).
 * - `data-tv-start="<selector>"`: coming into the group lands on what the selector names in it
 *   (the menu: on the page it is on).
 * - `data-tv-enter="up"`: the group is reached only moving that way (the menu, only with Up).
 *
 * A Magic Remote's pointer focuses what it rests on, so pointing and the arrows never disagree,
 * and its wheel moves up and down.
 */

export type Direction = 'left' | 'right' | 'up' | 'down'

const FOCUSABLE = '[data-tv-focus]'
const GROUP = '[data-tv-group]'
/** Where the keys belong to what has the focus (a menu, a list box, a text field, the player). */
const OWN_KEYS = '[role="menu"], [role="listbox"], [role="slider"], input, textarea, select, [contenteditable="true"], [data-tv-keys]'
/** Opened over the page: only what is inside it can take the focus. */
const MODAL = '[role="dialog"], [role="alertdialog"], [data-tv-scope]'
const TABBABLE = 'button:not([disabled]), a[href], input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"]), [role="radio"]:not([aria-disabled="true"])'

export const ARROWS: Record<string, Direction> = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down', Left: 'left', Right: 'right', Up: 'up', Down: 'down' }
/** webOS's Back is key 461; Tizen's 10009. In a desktop browser, Escape and Backspace stand in. */
export const isBack = (e: KeyboardEvent) => e.key === 'GoBack' || e.key === 'BrowserBack' || e.keyCode === 461 || e.keyCode === 10009 || e.key === 'Escape' || e.key === 'Backspace'

/** How the viewer last moved: rows follow the arrows, but hold still under a pointer. */
export let input: 'keys' | 'pointer' = 'keys'
const setInput = (next: typeof input) => {
  if (input === next) return
  input = next
  document.documentElement.dataset.tvInput = next
}

/** The item last focused in each group, for `data-tv-remember`. */
const lastIn = new WeakMap<Element, HTMLElement>()
/** Where the focus was before it went into a `data-tv-return` group. */
const cameFrom = new WeakMap<Element, HTMLElement>()

function visible(el: HTMLElement) {
  const r = el.getBoundingClientRect()
  return r.width > 0 && r.height > 0 && !el.closest('[inert], [aria-hidden="true"], [hidden]')
}

function scope(): ParentNode {
  const modals = document.querySelectorAll<HTMLElement>(MODAL)
  for (let i = modals.length - 1; i >= 0; i--) if (visible(modals[i]!)) return modals[i]!
  return document
}

function candidates(root: ParentNode): HTMLElement[] {
  const usable = (selector: string) => [...root.querySelectorAll<HTMLElement>(selector)].filter((el) => !el.matches(':disabled') && visible(el))
  // On the TV's own pages, what says so; in a dialog from the library, or a page shared with the
  // web (signing in, choosing a profile), whatever Tab would reach.
  if (root !== document) return usable(`${FOCUSABLE}, ${TABBABLE}`)
  const own = usable(FOCUSABLE)
  const page = document.querySelector('main')
  return own.length && page?.querySelector(FOCUSABLE) ? own : usable(`${FOCUSABLE}, ${TABBABLE}`)
}

const groupOf = (el: Element) => el.closest<HTMLElement>(GROUP)

/**
 * Where an item stands once the rows have come to rest. Right, then Down at once: the row is still
 * sliding, and measured there and then its card is a column or two from where it is going, so Down
 * went to what lies under that.
 */
function restingRect(el: HTMLElement): DOMRect {
  const r = el.getBoundingClientRect()
  let { x, y } = r
  for (let s = el.closest<HTMLElement>('[data-tv-slide]'); s; s = s.parentElement?.closest<HTMLElement>('[data-tv-slide]') ?? null) {
    const now = new DOMMatrixReadOnly(getComputedStyle(s).transform)
    const then = new DOMMatrixReadOnly(s.style.transform)
    // The page can be zoomed to fit the screen (detect.ts).
    const zoom = s.offsetWidth ? s.getBoundingClientRect().width / s.offsetWidth : 1
    x += (then.e - now.e) * zoom
    y += (then.f - now.f) * zoom
  }
  return new DOMRect(x, y, r.width, r.height)
}

/** The gap between two spans on a line: 0 where they overlap. */
const gap = (a0: number, a1: number, b0: number, b1: number) => Math.max(0, b0 - a1, a0 - b1)

/**
 * The best next item from `from` in a direction: ahead of it, as close as possible, and as much in
 * line with it as possible (being out of line costs more than being further ahead).
 */
function nearest(from: DOMRect, dir: Direction, items: HTMLElement[]): HTMLElement | undefined {
  let best: HTMLElement | undefined
  let bestScore = Infinity
  const fx = (from.left + from.right) / 2
  const fy = (from.top + from.bottom) / 2
  for (const el of items) {
    const r = restingRect(el)
    const cx = (r.left + r.right) / 2
    const cy = (r.top + r.bottom) / 2
    let ahead: number
    let aside: number
    let drift: number
    if (dir === 'right' || dir === 'left') {
      if (dir === 'right' ? cx <= fx + 1 || r.right <= from.right : cx >= fx - 1 || r.left >= from.left) continue
      ahead = dir === 'right' ? Math.max(0, r.left - from.right) : Math.max(0, from.left - r.right)
      aside = gap(from.top, from.bottom, r.top, r.bottom)
      drift = Math.abs(cy - fy)
    } else {
      if (dir === 'down' ? cy <= fy + 1 || r.bottom <= from.bottom : cy >= fy - 1 || r.top >= from.top) continue
      ahead = dir === 'down' ? Math.max(0, r.top - from.bottom) : Math.max(0, from.top - r.bottom)
      aside = gap(from.left, from.right, r.left, r.right)
      drift = Math.abs(cx - fx)
    }
    const score = ahead + aside * 3 + drift * 0.05
    if (score < bestScore) {
      bestScore = score
      best = el
    }
  }
  return best
}

/** Puts the focus on an item, without the browser scrolling: the pages place what has it. */
export function focus(el: HTMLElement | null | undefined) {
  if (!el) return false
  el.focus({ preventScroll: true })
  // On a page that scrolls (one shared with the web), what has the focus comes to the middle.
  const scroller = el.closest<HTMLElement>('[data-tv-scroll]')
  if (scroller && scroller.scrollHeight > scroller.clientHeight + 1) {
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches
    el.scrollIntoView({ block: 'center', behavior: reduce ? 'auto' : 'smooth' })
  }
  return document.activeElement === el
}

/** Moves the focus one step, among what `within` holds (else the page, or what is open over it); false where there is nothing that way. */
export function move(dir: Direction, within?: HTMLElement): boolean {
  const root = within ?? scope()
  const current = document.activeElement instanceof HTMLElement && root.contains(document.activeElement) ? document.activeElement : null
  const items = candidates(root)
  if (!current || !items.includes(current)) return focusDefault(root)

  const group = groupOf(current)
  const kind = group?.dataset.tvGroup
  // Along a row or column: the next item in it, in order.
  if ((kind === 'row' && (dir === 'left' || dir === 'right')) || (kind === 'column' && (dir === 'up' || dir === 'down'))) {
    const own = items.filter((el) => groupOf(el) === group)
    const next = own[own.indexOf(current) + (dir === 'right' || dir === 'down' ? 1 : -1)]
    if (next) return focus(next)
    // The end of a row is its end: the next row is Down, not Right (Left at its start still
    // reaches the menu at the side).
    if (kind === 'row' && dir === 'right') return false
  }
  // A page shared with the web (Settings) is a form read top to bottom: Up and Down go to the
  // previous or next line in its own order, as Tab would, not to whatever lies nearest.
  const page = root === document && !current.matches(FOCUSABLE) ? current.closest('main') : null
  if (page && (dir === 'up' || dir === 'down')) {
    const own = candidates(page)
    const here = current.getBoundingClientRect()
    const step = dir === 'down' ? 1 : -1
    for (let i = own.indexOf(current) + step; i >= 0 && i < own.length; i += step) {
      const at = own[i]!.getBoundingClientRect()
      // Past the items on the same line (a row of choices).
      if (dir === 'down' ? at.top >= here.bottom - 4 : at.bottom <= here.top + 4) return focus(own[i])
    }
    return false
  }
  // Out of a group that gives the focus back: to where it came from, where that is the way out.
  if (group?.hasAttribute('data-tv-return')) {
    const back = cameFrom.get(group)
    const others = items.filter((el) => groupOf(el) !== group)
    // From the bar onto a page chosen there (the focus stayed on the bar): to where that page starts,
    // once it's there, not to whatever lies under the place's name.
    if (dir === 'down' && group.matches(MENU) && !(back?.isConnected && visible(back))) return (focusPage(), true)
    const way = nearest(restingRect(current), dir, others)
    if (way && back?.isConnected && visible(back)) return focus(back)
    if (way) return focus(way)
  }
  // Off the end of a row or column: out of it, not back along it.
  const linear = kind === 'row' || kind === 'column'
  const outside = items.filter((el) => {
    if (el === current || (linear && groupOf(el) === group)) return false
    // A group reached only one way is out of reach the others.
    const to = groupOf(el)
    return !to || to === group || !to.dataset.tvEnter || to.dataset.tvEnter === dir
  })
  let target = nearest(restingRect(current), dir, outside)
  if (!target) return false
  // Into a group that starts somewhere of its own, or remembers where it was left.
  const into = groupOf(target)
  if (into && into !== group) {
    const start = into.dataset.tvStart && into.querySelector<HTMLElement>(into.dataset.tvStart)
    const kept = into.hasAttribute('data-tv-remember') ? lastIn.get(into) : undefined
    if (start && visible(start)) target = start
    else if (kept?.isConnected && visible(kept)) target = kept
  }
  return focus(target)
}

/** The page's first focus: what it marks `data-tv-default`, else its first item. */
export function focusDefault(root: ParentNode = scope()) {
  // On a page, its own content first: the menu above it is for going elsewhere.
  const page = root === document ? document.querySelector('main') : null
  const own = page ? candidates(page) : []
  const items = own.length ? own : candidates(root)
  return focus(items.find((el) => el.hasAttribute('data-tv-default')) ?? items[0])
}

/**
 * What Back does before it leaves the page: the innermost one registered first. A handler returns
 * true where it did something itself, or 'left' where it left the page itself.
 */
type BackHandler = () => boolean | 'left'
const backHandlers: BackHandler[] = []
/** Asked before what is open over the page is closed: the player, whose menus step back level by level. */
const firstHandlers: BackHandler[] = []

/** While mounted, Back asks `handler` first. `first`: before a dialog or menu open over the page is closed. */
export function useBack(handler: BackHandler, enabled = true, first = false) {
  useEffect(() => {
    if (!enabled) return
    const list = first ? firstHandlers : backHandlers
    list.push(handler)
    return () => {
      const i = list.lastIndexOf(handler)
      if (i >= 0) list.splice(i, 1)
    }
  }, [handler, enabled, first])
}

/*
 * The history guards. A TV browser's Back key does two things: the page gets the key, and the
 * browser goes back a page itself. Closing a menu or putting the player's controls away on the key
 * then left the page all the same. So above each page there are spare history entries, guards:
 * the browser's own step back takes one off, and Back decides here what it does. Where it leaves,
 * it leaves past the ones left.
 *
 * Chromium skips, on its Back, an entry a page added without the viewer pressing anything since:
 * a guard put back right after a Back would be jumped over, and the browser offered to close.
 * So guards are only added while a key is pressed (any but Back), up to STOCK of them: enough for
 * Backs one after another (the season list, the menu, the controls), topped up with the next key.
 *
 * A page that replaces another (the player's next episode) replaces the top guard: `skip` counts
 * the entries under the page that aren't its own, which leaving steps over as well.
 */
type Guarded = { zontvGuard?: true; zontvSkip?: number; zontvDepth?: number } | null
const STOCK = 3
const guardState = () => window.history.state as Guarded
/** How many guards the entry shown is above its page's own (0 on the page's own). */
const depthNow = () => (guardState()?.zontvGuard ? (guardState()?.zontvDepth ?? 1) : 0)
let skip = 0
/** The depth last seen: a pop to a lower one is a Back. */
let lastDepth = 0
/** Set while the app itself goes back (leavePage): that pop isn't a Back to act on. */
let leaving = false

/** After every navigation (the router's type of it): what is under the page, and where it stands. */
export function keepGuard(how: 'PUSH' | 'REPLACE' | 'POP') {
  const state = guardState()
  if (state?.zontvGuard) skip = state.zontvSkip ?? 0
  else if (how === 'PUSH') skip = 0
  // The router replaced the entry shown: the page's own and the guards under it stay below.
  else if (how === 'REPLACE') skip += lastDepth
  lastDepth = depthNow()
}

/** Up to STOCK guards above the page: only while a key is being pressed (see above). */
function topUp() {
  if (leaving) return
  let depth = depthNow()
  if (depth >= STOCK) return
  const { zontvGuard: _, zontvSkip: __, zontvDepth: ___, ...own } = (window.history.state ?? {}) as Record<string, unknown>
  while (depth < STOCK) {
    depth += 1
    window.history.pushState({ ...own, zontvGuard: true, zontvSkip: skip, zontvDepth: depth }, '')
  }
  lastDepth = depth
}

/** Leaves the page for the one before it, past its guards and what it replaced. */
export function leavePage(go: (delta: number) => void) {
  leaving = true
  go(-(depthNow() + skip + 1))
}

/**
 * What the TV's Back did, to the ZonTV server's log: LG's browser can't be watched from here
 * (no developer mode), so this is how its Back is seen. Small and few: one line per Back.
 */
function tvLog(event: string, extra: Record<string, unknown> = {}) {
  const token = (() => {
    for (const v of [...Object.values(sessionStorage), ...Object.values(localStorage)]) {
      const m = /"accessToken"\s*:\s*"([^"]+)"/i.exec(v)
      if (m) return m[1]
    }
  })()
  if (!token) return
  void fetch('/zontv/tvlog', {
    method: 'POST',
    keepalive: true,
    headers: { 'Content-Type': 'application/json', Authorization: `MediaBrowser Token="${token}"` },
    body: JSON.stringify({ event, path: location.pathname, depth: depthNow(), skip, length: history.length, ...extra }),
  }).catch(() => undefined)
}

/** Back, wherever it came from. Returns false where it left the page. */
function runBack(target: HTMLElement | null, goBack: () => boolean): boolean {
  setInput('keys')
  for (let i = firstHandlers.length - 1; i >= 0; i--) {
    const did = firstHandlers[i]!()
    if (did) return did !== 'left'
  }
  // The library's dialogs and menus close on Escape.
  if (target?.closest(MODAL + ', [role="menu"], [role="listbox"]')) {
    target.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', keyCode: 27, bubbles: true, cancelable: true }))
    return true
  }
  for (let i = backHandlers.length - 1; i >= 0; i--) {
    const did = backHandlers[i]!()
    if (did) return did !== 'left'
  }
  return !goBack()
}
/** The remote's own Back key (not Escape or Backspace on a keyboard): the browser goes back with it. */
const remoteBack = (e: KeyboardEvent) => e.keyCode === 461 || e.keyCode === 10009 || e.key === 'GoBack' || e.key === 'BrowserBack'

/** The menu along the top (TvShell's TopBar). */
const MENU = 'nav[data-tv-return]'

/** What the page showed when a place was chosen in the menu: the new one differs from it. */
let leftBehind: string | undefined
/** The frame focusPage waits in: one wait at a time, and none once another place is chosen. */
let waitingForPage = 0
/** Called as a place is chosen in the menu (TvShell's TopBar), before the page changes. */
export function noteLeaving() {
  cancelAnimationFrame(waitingForPage)
  leftBehind = document.querySelector('main')?.textContent ?? undefined
}

/**
 * The focus from the menu down to the page, once the page chosen is there (up to two seconds), not
 * the one left (two places can share a page, Films and Shows). There means: other than what was
 * shown when the place was chosen, and with something to focus, the TV's own items, or on a page
 * shared with the web anything Tab would reach.
 */
function focusPage() {
  cancelAnimationFrame(waitingForPage)
  let tries = 0
  let waits = 0
  const before = leftBehind
  leftBehind = undefined
  const again = () => void (waitingForPage = requestAnimationFrame(settle))
  const settle = () => {
    const page = document.querySelector('main')
    const changed = !!page && (before === undefined || page.textContent !== before)
    // Its first item still on its way (data-tv-wait: the featured title's Play), up to ten seconds.
    if (page?.hasAttribute('data-tv-wait') && ++waits < 600) return again()
    const ready = !!page && (!!page.querySelector(FOCUSABLE) || (tries > 15 && !!page.querySelector(TABBABLE)))
    if ((!changed || !ready) && ++tries < 120) return again()
    // Nothing on it to focus (an empty list): the bar keeps the focus, rather than its first place.
    if (!ready) return
    if (document.activeElement?.closest(MENU) || document.activeElement === document.body) focusDefault()
  }
  // The page is mostly there already: at once.
  settle()
}

/**
 * The card a page was left on, by the page's entry in the history (and who was watching): coming
 * back to that entry lands on it, a page opened anew starts at its top. `row` and `item` name it
 * (a card says so with `data-tv-spot`), `index` is its place in the row, should it be gone.
 */
export interface Spot {
  row: string
  item: string
  index: number
}
const spots = new Map<string, Spot>()
/** The entry of the page on screen; none on pages that keep no place (the player's). */
let spotKey: string | undefined
const spotRow = (el: Element) => el.closest<HTMLElement>('[data-tv-spots]')

function noteSpot(el: HTMLElement) {
  if (!spotKey || !el.closest('main')) return
  const row = spotRow(el)?.dataset.tvSpots
  const item = el.dataset.tvSpot
  // On the page's own buttons: it opens as it does the first time.
  if (!row || !item) return void spots.delete(spotKey)
  spots.set(spotKey, { row, item, index: [...el.parentElement!.children].indexOf(el) })
}

/** The card to come back to: itself, or once its row is there without it, the one in its place. */
function findSpot({ row, item, index }: Spot): HTMLElement | undefined {
  const line = [...document.querySelectorAll<HTMLElement>('main [data-tv-spots]')].find((el) => el.dataset.tvSpots === row)
  const cards = [...(line?.querySelectorAll<HTMLElement>('[data-tv-spot]') ?? [])]
  return cards.find((el) => el.dataset.tvSpot === item) ?? cards[Math.min(index, cards.length - 1)]
}

/** Moves at once, with nothing gliding there: the page is as it was left. */
function focusStill(el: HTMLElement) {
  const root = document.documentElement
  root.dataset.tvStill = ''
  focus(el)
  requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(() => delete root.dataset.tvStill)))
}

/** Keeps the page's place, and says where it was left, on coming back to it (for useInitialFocus). */
export function useSpot(): Spot | undefined {
  const { key } = useLocation()
  const user = useSession((s) => s.session?.userId)
  const at = `${user}/${key}`
  const [spot] = useState(() => spots.get(at))
  useLayoutEffect(() => {
    spotKey = at
    return () => void (spotKey = undefined)
  }, [at])
  return spot
}

/** A page's first focus, once what it marks as its default is there; or `spot`, the card it was left on. */
export function useInitialFocus(ready: boolean, spot?: Spot) {
  useLayoutEffect(() => {
    if (!ready) return
    const active = document.activeElement
    // Kept where it is, the menu the page was opened from included.
    if (active && active !== document.body && active.isConnected && active.matches(FOCUSABLE)) return
    const back = spot && findSpot(spot)
    if (back) return focusStill(back)
    // After the frame: the page has laid out (its rows placed). A page still without anything to
    // focus (its first row on its way) is waited for, up to two seconds; the row it was left in, too.
    let id = 0
    let tries = 0
    const settle = () => {
      // The viewer moved meanwhile.
      if (document.activeElement && document.activeElement !== document.body) return
      const page = document.querySelector('main')
      const late = spot && findSpot(spot)
      if (late) focusStill(late)
      else if (page && (spot || !page.querySelector(FOCUSABLE)) && ++tries < 120) id = requestAnimationFrame(settle)
      else focusDefault()
    }
    id = requestAnimationFrame(settle)
    return () => cancelAnimationFrame(id)
  }, [ready, spot])
}

/**
 * The remote's keys for the whole app, while the TV layout runs. `goBack` leaves the page (with
 * leavePage) and returns true, or false where there is nowhere to go back to.
 */
export function installRemote(goBack: () => boolean): () => void {
  document.documentElement.dataset.tvInput = input
  let wheelAt = 0
  // The remote's Back: done when the browser's own step back arrives (onPop); where it doesn't
  // come (an app that keeps the key to itself), shortly after the key.
  let waiting = 0
  let backFrom: HTMLElement | null = null
  const onPop = () => {
    const depth = depthNow()
    if (leaving) {
      leaving = false
      lastDepth = depth
      tvLog('pop-leaving')
      return
    }
    // Not a guard taken off (forward, or onto another page's entries): the router's.
    if (depth >= lastDepth) {
      lastDepth = depth
      tvLog('pop-other')
      return
    }
    lastDepth = depth
    window.clearTimeout(waiting)
    waiting = 0
    const from = backFrom ?? (document.activeElement instanceof HTMLElement ? document.activeElement : null)
    backFrom = null
    const stayed = runBack(from, goBack)
    tvLog('pop-back', { stayed })
  }

  const onKey = (e: KeyboardEvent) => {
    if (e.defaultPrevented) return
    const target = e.target instanceof HTMLElement ? e.target : null
    const own = target?.closest(OWN_KEYS)
    if (isBack(e)) {
      // A text field keeps Backspace; the library's dialogs and menus close on Escape themselves
      // (a keyboard's Escape: the remote's Back comes as Back).
      if (e.key === 'Backspace' && own) return
      if (e.key === 'Escape' && target?.closest(MODAL + ', [role="menu"], [role="listbox"]')) return
      e.preventDefault()
      if (remoteBack(e)) {
        tvLog('key', { keyCode: e.keyCode, key: e.key })
        // In a TV app the key comes alone (no step back follows): at once.
        if (inTvApp) return void runBack(target, goBack)
        if (waiting) return
        backFrom = target
        waiting = window.setTimeout(() => {
          waiting = 0
          backFrom = null
          const stayed = runBack(target, goBack)
          tvLog('key-back', { stayed })
        }, 350)
        return
      }
      runBack(target, goBack)
      return
    }
    const dir = ARROWS[e.key]
    if (dir) {
      // A text field keeps Left and Right for its cursor; Up and Down leave it.
      const field = own?.matches('input:not([type="range"]), textarea')
      if (own && !(field && (dir === 'up' || dir === 'down'))) return
      e.preventDefault()
      setInput('keys')
      move(dir)
      return
    }
    // OK on something that isn't a button or link of its own.
    if (e.key === 'Enter' && target?.matches(`${FOCUSABLE}, [role="radio"], [role="checkbox"], [role="switch"]`) && !target.matches('button, a, input, select, textarea, summary')) {
      e.preventDefault()
      target.click()
    }
  }

  const onPointer = (e: MouseEvent) => {
    // The pointer only counts when it moved: a row sliding under a resting pointer isn't a choice.
    if (e.movementX === 0 && e.movementY === 0) return
    setInput('pointer')
    const el = e.target instanceof Element ? e.target.closest<HTMLElement>(FOCUSABLE) : null
    if (el && el !== document.activeElement && !el.matches(':disabled')) focus(el)
  }

  const onWheel = (e: WheelEvent) => {
    if (e.target instanceof Element && e.target.closest(OWN_KEYS)) return
    const now = performance.now()
    if (now - wheelAt < 180 || Math.abs(e.deltaY) < 4) return
    wheelAt = now
    setInput('keys')
    move(e.deltaY > 0 ? 'down' : 'up')
  }

  const onFocusIn = (e: FocusEvent) => {
    const el = e.target
    if (!(el instanceof HTMLElement)) return
    noteSpot(el)
    for (let g = groupOf(el); g; g = groupOf(g.parentElement ?? document.body)) {
      lastIn.set(g, el)
      if (g.hasAttribute('data-tv-return') && e.relatedTarget instanceof HTMLElement && !g.contains(e.relatedTarget)) cameFrom.set(g, e.relatedTarget)
      if (!g.parentElement) break
    }
  }

  // A closed dropdown or menu button opens on the arrows in the library: on a TV the arrows move
  // on past it, and OK opens it. Taken before it sees them.
  const onTrigger = (e: KeyboardEvent) => {
    // A key pressed (not Back): the moment guards can be added that the browser keeps.
    if (!isBack(e)) topUp()
    const target = e.target instanceof HTMLElement ? e.target : null
    // A radio group chooses with the arrows in the library: on a TV they move, and OK chooses.
    const radio = !!target?.closest('[role="radiogroup"]')
    if (!radio && (!target?.matches('[role="combobox"], [aria-haspopup]:not([aria-haspopup="false"])') || target.getAttribute('aria-expanded') === 'true')) return
    if (!target) return
    if (radio && e.key === 'Enter' && target.matches('[role="radio"]')) {
      e.preventDefault()
      e.stopPropagation()
      target.click()
      return
    }
    // The player's controls have their own keys (playerRemote).
    if (target.matches('input') || target.closest('[data-slot="video-player"]')) return
    const dir = ARROWS[e.key]
    if (!dir) return
    e.preventDefault()
    e.stopPropagation()
    setInput('keys')
    move(dir)
  }
  window.addEventListener('popstate', onPop)
  window.addEventListener('keydown', onTrigger, true)
  window.addEventListener('keydown', onKey)
  window.addEventListener('mousemove', onPointer, { passive: true })
  window.addEventListener('wheel', onWheel, { passive: true })
  document.addEventListener('focusin', onFocusIn)
  return () => {
    window.clearTimeout(waiting)
    window.removeEventListener('popstate', onPop)
    window.removeEventListener('keydown', onTrigger, true)
    window.removeEventListener('keydown', onKey)
    window.removeEventListener('mousemove', onPointer)
    window.removeEventListener('wheel', onWheel)
    document.removeEventListener('focusin', onFocusIn)
  }
}
