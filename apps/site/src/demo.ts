import { films, type Film } from './films.ts'

/**
 * The home page's screen, used as the TV is: a row of films, and above it the artwork, name and
 * story of the one with the focus. It re-creates the app's TV layout (TvRowsPage, TvRow, Billboard,
 * spatial.ts) in a page that still scrolls, so the arrows are borrowed and always given back:
 * they are taken only once Left or Right, Tab or a click has gone into the screen, and Down past
 * the row or Esc lets go.
 */

const screen = document.querySelector<HTMLElement>('.screen')!
const stage = screen.querySelector<HTMLElement>('.stage-art')!
const room = stage.querySelector<HTMLElement>('[data-room]')!
const pitch = screen.querySelector<HTMLElement>('.pitch')!
const told = screen.querySelector<HTMLElement>('.film')!
const row = screen.querySelector<HTMLElement>('.cards')!
const shelf = screen.querySelector<HTMLElement>('.shelf-window')!
const cards = [...row.querySelectorAll<HTMLButtonElement>('.card')]
const watch = told.querySelector<HTMLAnchorElement>('.film-page')!
const back = told.querySelector<HTMLButtonElement>('.film-back')!
const still = matchMedia('(prefers-reduced-motion: reduce)')
/** The row is moved by a finger there, not by the focus (style.css). */
const upright = matchMedia('(max-width: 760px), (max-aspect-ratio: 1 / 1) and (max-width: 1100px)')

const large = import.meta.glob<string>('../art/*-art.avif', { eager: true, query: '?url', import: 'default' })
const small = import.meta.glob<string>('../art/*-art-small.avif', { eager: true, query: '?url', import: 'default' })
const artOf = (film: Film) => (innerWidth * devicePixelRatio > 1300 ? large[`../art/${film.id}-art.avif`] : small[`../art/${film.id}-art-small.avif`])!

const filmOf = (card: HTMLElement) => films.find((f) => f.id === card.dataset.film)!

/** The card that is lit, by the focus or by the pointer resting on it. */
let lit: HTMLButtonElement | undefined
/** The film whose own page is open in the screen. */
let open: Film | undefined

// ---- What the screen shows -----------------------------------------------------------------------

/**
 * Each picture in a black layer as large as the stage: the layer fades, so a picture that is moved
 * aside, its edge in the dark, still covers the one before it.
 */
const pictures = new Map<string, HTMLElement>()
function picture(film: Film) {
  let layer = pictures.get(film.id)
  if (!layer) {
    const img = Object.assign(new Image(), { alt: '', decoding: 'async', src: artOf(film) })
    img.style.setProperty('--focus', film.focus)
    layer = document.createElement('div')
    layer.className = 'layer'
    if (film.shift) {
      layer.style.setProperty('--shift', film.shift)
      layer.dataset.shifted = ''
    }
    layer.append(img)
    pictures.set(film.id, layer)
  }
  return layer
}

let wanted: HTMLElement = room
/** Crossfades to a picture. The one before stays under it until it is drawn: never through black. */
async function show(layer: HTMLElement) {
  if (wanted === layer) return
  wanted = layer
  await layer
    .querySelector('img')!
    .decode()
    .catch(() => {})
  if (wanted !== layer) return
  const before = [...stage.children].filter((el) => el !== layer)
  // On top and unseen at once, wherever it was, so that the next frame can fade it in.
  if (stage.lastElementChild !== layer) {
    layer.style.transition = 'none'
    layer.removeAttribute('data-on')
    stage.append(layer)
    void layer.offsetWidth
    layer.style.transition = ''
  }
  layer.setAttribute('data-on', '')
  setTimeout(
    () => {
      if (wanted === layer) for (const el of before) el.removeAttribute('data-on')
    },
    still.matches ? 0 : 620,
  )
}

function tell(film: Film | undefined) {
  screen.dataset.shows = film ? 'film' : 'pitch'
  pitch.toggleAttribute('data-off', !!film)
  pitch.inert = !!film
  told.toggleAttribute('data-off', !film)
  if (!film) return void show(room)
  void show(picture(film))
  if (told.dataset.film === film.id) return
  told.dataset.film = film.id
  told.querySelector('.film-name')!.textContent = film.name
  told.querySelector('.facts')!.replaceChildren(...[film.year, `${film.minutes} min`, film.kind].map((fact) => Object.assign(document.createElement('span'), { textContent: String(fact) })))
  told.querySelector('.story')!.textContent = film.story
  told.querySelector('.made')!.textContent = `${film.makers}. Free to share under ${film.licence}.`
  watch.href = film.page
  watch.setAttribute('aria-label', `Watch the film ${film.name} at Blender Studio`)
  told.removeAttribute('data-new')
  void told.offsetWidth
  told.setAttribute('data-new', '')
}

/** The title follows once the focus rests (TV: 160 ms), so a run along the row doesn't load every picture. */
let resting = 0
function light(card: HTMLButtonElement | undefined) {
  if (lit === card) return
  lit?.removeAttribute('data-lit')
  lit = card
  card?.setAttribute('data-lit', '')
  if (card) screen.setAttribute('data-lit', 'elsewhere')
  else screen.removeAttribute('data-lit')
  clearTimeout(resting)
  resting = window.setTimeout(() => !open && tell(card && filmOf(card)), card ? 160 : 260)
}

/** TV: the lit card stands at the left edge and the row slides under it, as far as the row goes. */
let slid = 0
function slide(card: HTMLElement) {
  if (upright.matches) {
    // Only along: scrollIntoView would also pull the page to the row.
    const item = card.parentElement!
    return shelf.scrollTo({ left: item.offsetLeft - row.offsetLeft - parseFloat(getComputedStyle(row).paddingLeft), behavior: still.matches ? 'auto' : 'smooth' })
  }
  const first = cards[0]!.parentElement!
  // The last card, grown, still ends inside the page's margin.
  const most = Math.max(0, row.scrollWidth + card.offsetWidth * 0.135 - shelf.clientWidth)
  slid = Math.min(card.parentElement!.offsetLeft - first.offsetLeft, most)
  row.style.transform = `translateX(${-slid}px)`
}

// ---- A film's own page ---------------------------------------------------------------------------

function openFilm(card: HTMLButtonElement) {
  open = filmOf(card)
  light(card)
  slide(card)
  clearTimeout(resting)
  tell(open)
  screen.setAttribute('data-open', '')
  watch.focus({ preventScroll: true })
  // The page's own button is the white one now, also where a finger gives no focus to see.
  screen.removeAttribute('data-lit')
  if (upright.matches) screen.scrollIntoView({ block: 'start', behavior: still.matches ? 'auto' : 'smooth' })
}

/** Back to the card it was opened from. */
function closeFilm() {
  const card = cards.find((c) => filmOf(c) === open)
  open = undefined
  screen.removeAttribute('data-open')
  card?.focus({ preventScroll: true })
}

/** Off the screen: the pitch comes back, and the arrows are the page's again. */
function letGo() {
  const focused = document.activeElement
  if (focused instanceof HTMLElement && screen.contains(focused)) focused.blur()
  open = undefined
  screen.removeAttribute('data-open')
  light(undefined)
}

// ---- Keys, pointer, finger -----------------------------------------------------------------------

const inView = () => scrollY < innerHeight * 0.4
const focus = (el: HTMLElement | null | undefined) => (el?.focus({ preventScroll: true }), !!el)

/** What an arrow does from where the focus is; false leaves the key to the browser. */
function press(key: string): boolean {
  const at = document.activeElement as HTMLElement | null
  const card = cards.indexOf(at as HTMLButtonElement)
  if (card >= 0) {
    if (key === 'ArrowRight') return focus(cards[Math.min(card + 1, cards.length - 1)])
    if (key === 'ArrowLeft') return focus(cards[Math.max(card - 1, 0)])
    if (key === 'ArrowUp') {
      if (open) return focus(watch)
      // The film's words make way for the page's own, whose buttons take the focus.
      light(undefined)
      clearTimeout(resting)
      tell(undefined)
      return focus(pitch.querySelector<HTMLElement>('.button'))
    }
    if (key === 'ArrowDown') {
      letGo()
      screen.nextElementSibling?.scrollIntoView({ behavior: still.matches ? 'auto' : 'smooth' })
      return true
    }
  }
  const group = at?.closest('.buttons')
  if (group && screen.contains(group)) {
    const buttons = [...group.querySelectorAll<HTMLElement>('.button')]
    const button = buttons.indexOf(at!)
    if (key === 'ArrowRight') return focus(buttons[button + 1]) || true
    if (key === 'ArrowLeft') return focus(buttons[button - 1]) || true
    if (key === 'ArrowUp') return focus(document.querySelector<HTMLElement>('.capsule [aria-current]'))
    if (key === 'ArrowDown') return focus(open ? cards.find((c) => filmOf(c) === open) : (nearest() ?? cards[0]))
  }
  if (at?.closest('.capsule') && key === 'ArrowDown' && inView()) return focus(open ? watch : pitch.querySelector<HTMLElement>('.button'))
  // Nothing has the focus: Left or Right picks up the remote. Up and Down stay the page's.
  if ((!at || at === document.body) && inView() && (key === 'ArrowRight' || key === 'ArrowLeft')) return focus(cards[0])
  return false
}
/** The card at the left edge, where the row was left. */
const nearest = () => cards.find((c) => c.parentElement!.offsetLeft - cards[0]!.parentElement!.offsetLeft >= slid - 1)

addEventListener('keydown', (e) => {
  if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || e.defaultPrevented) return
  if (e.key === 'Escape') {
    if (open) closeFilm()
    else if (screen.contains(document.activeElement)) letGo()
    else return
    e.preventDefault()
  } else if (e.key.startsWith('Arrow') && press(e.key)) e.preventDefault()
})

for (const card of cards) {
  card.addEventListener('focus', () => {
    light(card)
    // Pressed rather than walked to: it moves once it is opened, or it would slip from under the finger
    // before the press has become a click.
    if (card.matches(':focus-visible')) slide(card)
    // Another film chosen in the row under an open one: the page is that film's now.
    if (open && open !== filmOf(card)) tell((open = filmOf(card)))
  })
  card.addEventListener('click', () => openFilm(card))
}
back.addEventListener('click', closeFilm)
// Under an open film the white shape is on the card or on the buttons, wherever the keyboard is.
screen.addEventListener('focusin', (e) => open && screen.toggleAttribute('data-lit', cards.includes(e.target as HTMLButtonElement)))
screen.addEventListener('focusout', (e) => {
  const to = e.relatedTarget
  // The window itself left, or nothing yet: as it was.
  if (!(to instanceof Node)) return
  if (cards.includes(to as HTMLButtonElement)) return
  if (open && screen.contains(to)) return
  if (open) {
    open = undefined
    screen.removeAttribute('data-open')
  }
  light(undefined)
})

// The mouse resting on a card lights it, and the page's own words come back once it leaves the row.
// Only a mouse that moves: a page scrolled under a still one chooses nothing.
row.addEventListener('pointermove', (e) => {
  if (e.pointerType !== 'mouse' || open) return
  const card = (e.target as Element).closest<HTMLButtonElement>('.card')
  if (card && card !== lit) light(card)
})
row.addEventListener('pointerleave', (e) => {
  if (e.pointerType !== 'mouse' || open) return
  const focused = cards.find((c) => c === document.activeElement && c.matches(':focus-visible'))
  light(focused)
})

// ---- Start ---------------------------------------------------------------------------------------

screen.querySelector<HTMLElement>('.keys')!.hidden = false
addEventListener('resize', () => lit && lit === document.activeElement && slide(lit))
// The other pictures once the page has settled, so that the first film is there when it is asked for.
const idle = window.requestIdleCallback ?? ((run: () => void) => setTimeout(run, 1500))
addEventListener('load', () => idle(() => !(navigator as { connection?: { saveData?: boolean } }).connection?.saveData && films.slice(0, upright.matches ? 1 : 4).forEach(picture)))
