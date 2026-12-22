// What the app expects of a browser and an older TV's doesn't have (index: old/index.ts). What is
// JavaScript's own comes from core-js; this is the rest: the page's side of it.
import 'focus-visible'
import { WATCHED } from './watched'

// --- Small things missing by name -----------------------------------------------------------

const element = Element.prototype
if (!element.replaceChildren) {
  const replaceChildren = function (this: ParentNode, ...nodes: (Node | string)[]) {
    while (this.lastChild) this.lastChild.remove()
    this.append(...nodes)
  }
  element.replaceChildren = Document.prototype.replaceChildren = DocumentFragment.prototype.replaceChildren = replaceChildren
}
if (!element.getAnimations) element.getAnimations = () => []

if (!('reason' in AbortSignal.prototype)) {
  // The reason goes with the signal, as an AbortError where none is given.
  const reasons = new WeakMap<AbortSignal, unknown>()
  const abort = AbortController.prototype.abort
  AbortController.prototype.abort = function (reason?: unknown) {
    if (!this.signal.aborted) reasons.set(this.signal, reason ?? new DOMException('signal is aborted without reason', 'AbortError'))
    abort.call(this)
  }
  Object.defineProperty(AbortSignal.prototype, 'reason', { configurable: true, get: (function (this: AbortSignal) { return reasons.get(this) }) })
}
AbortSignal.prototype.throwIfAborted ??= function (this: AbortSignal) {
  if (this.aborted) throw this.reason
}
AbortSignal.timeout ??= (ms: number) => {
  const controller = new AbortController()
  setTimeout(() => controller.abort(new DOMException('signal timed out', 'TimeoutError')), ms)
  return controller.signal
}

// Only what holds on to it: nothing is ever let go, which a TV's short visits can bear.
const scope = globalThis as { WeakRef?: unknown }
scope.WeakRef ??= class {
  #held: object
  constructor(held: object) {
    this.#held = held
  }
  deref() {
    return this.#held
  }
}

// `:focus-visible` (86) asked for from a script: the attribute focus-visible keeps instead.
if (!CSS.supports('selector(:focus-visible)')) {
  for (const name of ['matches', 'closest', 'querySelector', 'querySelectorAll'] as const) {
    const own = element[name] as (selector: string) => unknown
    Object.assign(element, {
      [name](this: Element, selector: string) {
        return own.call(this, selector.replace(/:focus-visible/g, '[data-focus-visible-added]'))
      },
    })
  }
}

// --- Styles set from scripts ----------------------------------------------------------------

type Styles = CSSStyleDeclaration & Record<string, string>
const styles = CSSStyleDeclaration.prototype as Styles

/** A style property this browser doesn't know, written as others it does. */
function styleAs(name: string, set: (style: Styles, value: string) => void, get: (style: Styles) => string) {
  if (name in document.documentElement.style) return
  Object.defineProperty(styles, name, {
    configurable: true,
    get(this: Styles) {
      return get(this)
    },
    set(this: Styles, value: string) {
      set(this, value)
    },
  })
}

// Masks had their prefix until 120.
for (const part of ['Image', 'Size', 'Position', 'Repeat'])
  styleAs(`mask${part}`, (style, value) => (style[`webkitMask${part}`] = value), (style) => style[`webkitMask${part}`] ?? '')
styleAs('maskComposite', (style, value) => (style.webkitMaskComposite = value === 'intersect' ? 'source-in' : 'source-over'), (style) => style.webkitMaskComposite ?? '')
styleAs('inset', (style, value) => (style.top = style.right = style.bottom = style.left = value), (style) => style.top)
styleAs('insetInlineStart', (style, value) => (style.left = value), (style) => style.left)
styleAs('insetInlineEnd', (style, value) => (style.right = value), (style) => style.right)
// `scale`, `translate` and `rotate` on their own (104): the variables old/styles.ts makes them of.
for (const part of ['translate', 'rotate', 'scale'])
  styleAs(
    part,
    (style, value) => {
      const now = value && value !== 'none' ? `${part}(${part === 'rotate' ? value : value.trim().split(/\s+(?![^(]*\))/).join(', ')})` : ''
      if (now) {
        style.setProperty(`--old-${part}`, now)
        style.transform = 'var(--old-translate) var(--old-rotate) var(--old-scale) var(--old-transform)'
      } else {
        style.removeProperty(`--old-${part}`)
        style.transform = ''
      }
    },
    (style) => style.getPropertyValue(`--old-${part}`) || 'none',
  )

// --- What the page's own elements tell their styles ------------------------------------------

const noRatio = !CSS.supports('aspect-ratio: 1')

/** data-has: which of WATCHED each element holds (the styles' `:has()`). */
let marked = new Set<Element>()
function markHas() {
  const now = new Map<Element, number[]>()
  WATCHED.forEach(({ has, on }, n) => {
    const child = has.startsWith('>')
    for (const inner of document.querySelectorAll(child ? has.slice(1) : has.replace(/^:is\((.*)\)$/, '$1'))) {
      const holder = child ? inner.parentElement : inner.parentElement?.closest(on)
      if (!holder?.matches(on)) continue
      const list = now.get(holder)
      if (!list) now.set(holder, [n])
      else if (!list.includes(n)) list.push(n)
    }
  })
  for (const el of marked) if (!now.has(el)) el.removeAttribute('data-has')
  for (const [el, list] of now) if (el.getAttribute('data-has') !== list.join(' ')) el.setAttribute('data-has', list.join(' '))
  marked = new Set(now.keys())
}

/**
 * The height of what is as wide as its place and has a fixed shape (`aspect-ratio`, 88): posters,
 * stills. Set as they come in, before they are first drawn, and again when their width changes.
 */
const shaped = new WeakMap<Element, number>()
const widths = new ResizeObserver((entries) => entries.forEach(({ target }) => shape(target as HTMLElement)))
function shape(el: HTMLElement) {
  const ratio = shaped.get(el)
  if (!ratio || !el.isConnected) return
  // A button is as wide as it is high; everything else the other way round.
  if (el.tagName === 'BUTTON') return void (el.style.width = `${el.offsetHeight * ratio}px`)
  const height = `${el.offsetWidth / ratio}px`
  if (el.offsetWidth && el.style.height !== height) el.style.height = height
}
function findShapes() {
  const found: HTMLElement[] = []
  for (const el of document.querySelectorAll<HTMLElement>('[class*="aspect-"]')) {
    if (shaped.has(el)) continue
    const [w, h = '1'] = getComputedStyle(el).getPropertyValue('--old-ratio').split('/')
    shaped.set(el, Number(w) / Number(h) || 0)
    if (shaped.get(el)) found.push(el)
  }
  for (const el of found) {
    shape(el)
    widths.observe(el)
  }
}

// Told of changes before the next picture is drawn, so nothing is seen without them. `:has()` is an
// attribute in these styles whether the browser knows it (from 105) or not.
function look() {
  markHas()
  if (noRatio) findShapes()
}
new MutationObserver(look).observe(document, { subtree: true, childList: true })
look()
