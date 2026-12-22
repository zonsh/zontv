import type { KeyboardEvent } from 'react'

/**
 * Arrow keys over the rows of cards, for a keyboard or a TV remote. Each row is one stop for Tab
 * (the card last focused in it); Left and Right move along a row, Up and Down to the card in the
 * same column of the row above or below. Up from the first row goes to what is marked
 * `data-roving-above` (Home's hero buttons), and Down from there back into the rows.
 *
 * In the DOM: a row is `[data-roving-row]`, its cards `[data-roving-item]` rendered with
 * tabIndex -1; `settle` gives one of them the row's tab stop.
 *
 * A grid of posters, or a list of episodes, is `[data-roving-grid]` instead (onGridKeyDown): one
 * tab stop too, Left and Right to the item before or after, Up and Down to the nearest item on
 * the line above or below, however many columns the screen makes.
 */
const ROW = '[data-roving-row]'
const GRID = '[data-roving-grid]'
const ITEM = '[data-roving-item]'

const itemsOf = (row: Element) => [...row.querySelectorAll<HTMLElement>(ITEM)]
const rows = () => [...document.querySelectorAll<HTMLElement>(ROW)].filter((row) => itemsOf(row).length > 0)

/** The row's (or grid's) tab stop: the item that had it, or its first. Run when its items change. */
export function settle(row: HTMLElement | null) {
  if (!row) return
  const items = itemsOf(row)
  const current = items.find((item) => item.tabIndex === 0) ?? items[0]
  for (const item of items) item.tabIndex = item === current ? 0 : -1
}

/** Make this card its row's tab stop and move to it, showing it whole. */
function focusItem(item: HTMLElement, vertical = false) {
  const row = item.closest(`${ROW}, ${GRID}`)
  if (row) for (const other of itemsOf(row)) other.tabIndex = other === item ? 0 : -1
  item.focus({ preventScroll: true })
  // Nothing the keyboard does animates: the page and the row jump to it.
  item.scrollIntoView({ block: vertical ? 'center' : 'nearest', inline: 'nearest' })
}

/** The card of a row nearest a horizontal position: the same column, as near as the rows allow. */
function nearest(row: HTMLElement, x: number) {
  return nearestOf(itemsOf(row), x)
}

function nearestOf(items: HTMLElement[], x: number) {
  let best: HTMLElement | undefined
  let distance = Infinity
  for (const item of items) {
    const d = Math.abs(item.getBoundingClientRect().left - x)
    if (d < distance) [best, distance] = [item, d]
  }
  return best
}

/** The first row's tab stop, for Down from above the rows. */
function enterRows() {
  const first = rows()[0]
  const item = first && (itemsOf(first).find((i) => i.tabIndex === 0) ?? itemsOf(first)[0])
  if (item) focusItem(item, true)
  return !!item
}

/** On a row: arrow keys, Home and End between its cards and to the rows around it. */
export function onRowKeyDown(e: KeyboardEvent<HTMLElement>) {
  if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return
  const item = (e.target as HTMLElement).closest<HTMLElement>(ITEM)
  const row = item?.closest<HTMLElement>(ROW)
  if (!item || !row) return
  const items = itemsOf(row)
  const at = items.indexOf(item)
  let next: HTMLElement | undefined
  let vertical = false
  switch (e.key) {
    case 'ArrowLeft':
    case 'ArrowRight': {
      const rtl = getComputedStyle(row).direction === 'rtl'
      next = items[at + ((e.key === 'ArrowRight') !== rtl ? 1 : -1)]
      break
    }
    case 'Home':
      next = items[0]
      break
    case 'End':
      next = items.at(-1)
      break
    case 'ArrowUp':
    case 'ArrowDown': {
      const all = rows()
      const to = all[all.indexOf(row) + (e.key === 'ArrowDown' ? 1 : -1)]
      vertical = true
      if (to) next = nearest(to, item.getBoundingClientRect().left)
      else if (e.key === 'ArrowUp') {
        const above = document.querySelector<HTMLElement>('[data-roving-above]')
        const target = above?.querySelector<HTMLElement>('a[href], button:not(:disabled)')
        if (target) {
          e.preventDefault()
          target.focus({ preventScroll: true })
          target.scrollIntoView({ block: 'center' })
        }
        return
      }
      break
    }
    default:
      return
  }
  // At an end the key does nothing (rather than scrolling the page under the focus).
  e.preventDefault()
  if (next) focusItem(next, vertical)
}

/** On what sits above the rows: Down goes into them. */
export function onAboveKeyDown(e: KeyboardEvent<HTMLElement>) {
  if (e.key !== 'ArrowDown' || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return
  if (enterRows()) e.preventDefault()
}

/**
 * In a grid or list: Left and Right to the item before or after (in reading order), Up and Down to
 * the nearest item on the line above or below, Home and End to the first and last.
 */
export function onGridKeyDown(e: KeyboardEvent<HTMLElement>) {
  if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return
  const item = (e.target as HTMLElement).closest<HTMLElement>(ITEM)
  const grid = item?.closest<HTMLElement>(GRID)
  if (!item || !grid) return
  const items = itemsOf(grid)
  const at = items.indexOf(item)
  let next: HTMLElement | undefined
  switch (e.key) {
    case 'ArrowLeft':
    case 'ArrowRight': {
      const rtl = getComputedStyle(grid).direction === 'rtl'
      next = items[at + ((e.key === 'ArrowRight') !== rtl ? 1 : -1)]
      break
    }
    case 'Home':
      next = items[0]
      break
    case 'End':
      next = items.at(-1)
      break
    case 'ArrowUp':
    case 'ArrowDown': {
      // The line is read from the layout, so it follows the columns the screen makes.
      const down = e.key === 'ArrowDown'
      const top = item.getBoundingClientRect().top
      const beyond = (down ? items.slice(at + 1) : items.slice(0, at).reverse()).filter((other) => Math.abs(other.getBoundingClientRect().top - top) > 1)
      const lineTop = beyond[0]?.getBoundingClientRect().top
      if (lineTop != null) next = nearestOf(beyond.filter((other) => Math.abs(other.getBoundingClientRect().top - lineTop) <= 1), item.getBoundingClientRect().left)
      break
    }
    default:
      return
  }
  // At the first or last line, Up and Down scroll the page as usual (to the filters above, say);
  // at an end of the line Left and Right do nothing.
  if (!next && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) return
  e.preventDefault()
  if (next) focusItem(next, true)
}
