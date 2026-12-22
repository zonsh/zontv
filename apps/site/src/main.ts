/** On every page: the capsule's focus and its backing, the guide's white shape, the recording, which step is in view. */

import narrow from '../art/shot-tv-loop-phone.mp4?url'
import wide from '../art/shot-tv-loop.mp4?url'

const LOCAL = /^(https?:\/\/)?(localhost|127\.|\[::1\])/i
const IN_A_CONTAINER = 'Inside a container, localhost is the container itself, not your machine. Use the address of the machine Jellyfin runs on, such as http://192.168.1.10:8096.'

capsule()
for (const guide of document.querySelectorAll<HTMLElement>('[data-guide]')) follow(guide)
steps()
backing()
for (const loop of document.querySelectorAll<HTMLElement>('[data-loop]')) recording(loop)

/**
 * The focus in the capsule (TV: TvShell's TopBar): a whole second capsule, white with dark names,
 * seen only through a shape that glides to the name under the pointer or the keyboard's focus.
 */
function capsule() {
  const nav = document.querySelector<HTMLElement>('.capsule')!
  const here = nav.querySelector<HTMLElement>('.here')!
  const lit = nav.querySelector<HTMLElement>('.lit')!
  const place = (mark: HTMLElement, cell: HTMLElement | null) => {
    if (!cell) return void mark.removeAttribute('data-on')
    // Glides from a name to the next; comes in where it belongs after having been away.
    mark.toggleAttribute('data-glides', mark.hasAttribute('data-on'))
    mark.style.setProperty('--left', `${cell.offsetLeft}px`)
    mark.style.setProperty('--right', `${nav.offsetWidth - cell.offsetLeft - cell.offsetWidth}px`)
    mark.setAttribute('data-on', '')
  }
  let hovered: HTMLElement | null = null
  const settle = () => {
    const focused = nav.querySelector<HTMLElement>('a:focus-visible')
    place(here, nav.querySelector<HTMLElement>('[aria-current]'))
    place(lit, hovered ?? focused)
  }
  nav.addEventListener('pointerover', (e) => {
    if (e.pointerType !== 'mouse') return
    hovered = (e.target as Element).closest<HTMLElement>('a.cell') ?? hovered
    settle()
  })
  nav.addEventListener('pointerleave', () => ((hovered = null), settle()))
  nav.addEventListener('focusin', settle)
  nav.addEventListener('focusout', () => requestAnimationFrame(settle))
  // Left and Right along it, as with a remote.
  nav.addEventListener('keydown', (e) => {
    const by = { ArrowLeft: -1, ArrowRight: 1 }[e.key]
    if (!by || e.altKey || e.ctrlKey || e.metaKey) return
    const cells = [...nav.querySelectorAll<HTMLElement>('a.cell')]
    cells[cells.indexOf(document.activeElement as HTMLElement) + by]?.focus()
    e.preventDefault()
  })
  settle()
  new ResizeObserver(settle).observe(nav)
}

/**
 * The guide's one white shape: on the address to change, then on Copy, then on the command that
 * starts it, then on "Open it". It only shows what is next; it never scrolls or takes the focus.
 * On the home page ("quiet") the white shape stays on the page's own button.
 */
function follow(guide: HTMLElement) {
  const file = guide.querySelector<HTMLElement>('.compose')!
  const address = file.querySelector<HTMLElement>('.address')!
  const example = file.dataset.example!
  // Before a release the file is only shown.
  if (!file.hasAttribute('data-copy')) return
  const note = file.querySelector<HTMLElement>('[data-note]')!
  const quiet = guide.dataset.guide === 'quiet'
  const start = guide.querySelector<HTMLElement>('#start .copy')
  const next = [address, file.querySelector<HTMLElement>('.copy')!, start, guide.querySelector<HTMLElement>('.go')].filter((el) => !!el)
  let at = 0
  const light = (step: number) => {
    if (quiet) return
    at = Math.min(step, next.length - 1)
    next.forEach((el, i) => el.toggleAttribute('data-next', i === at))
  }

  address.contentEditable = 'plaintext-only'
  // Firefox before 136 doesn't know that value.
  if (address.contentEditable !== 'plaintext-only') address.contentEditable = 'true'
  address.spellcheck = false
  address.setAttribute('role', 'textbox')
  address.setAttribute('aria-label', 'The address of your Jellyfin server')
  const typed = () => address.textContent!.replace(/["']/g, '').trim()
  const tell = (text = '') => {
    if (note.textContent !== text) note.textContent = text
    note.hidden = !text
  }
  address.addEventListener('focus', () => {
    if (typed() === example) getSelection()?.selectAllChildren(address)
  })
  address.addEventListener('input', () => tell(LOCAL.test(typed()) ? IN_A_CONTAINER : ''))
  address.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return
    e.preventDefault()
    address.blur()
  })
  address.addEventListener('blur', () => {
    const { text, problem } = read(typed() || example)
    address.textContent = text
    tell(problem)
    if (at === 0 && text !== example && !problem) light(1)
  })
  // The file as shown, for "Download": with the address typed in it.
  file.querySelector<HTMLAnchorElement>('.download')!.addEventListener('click', (e) => {
    const a = e.currentTarget as HTMLAnchorElement
    a.download = 'docker-compose.yml'
    a.href = URL.createObjectURL(new Blob([`${file.querySelector('code')!.textContent}\n`], { type: 'text/yaml' }))
    light(2)
  })
  guide.addEventListener('copied', (e) => {
    const button = e.target as HTMLElement
    if (button.closest('.compose')) light(2)
    else if (button === start) light(3)
  })
  light(0)
}

function parse(text: string): URL | null {
  try {
    return new URL(text)
  } catch {
    return null
  }
}

/**
 * What was typed, as the file needs it: "192.168.1.10:8096" gets its http, a page copied from the
 * browser loses Jellyfin's own /web. What ZonTV would refuse is left, and said.
 */
function read(typed: string): { text: string; problem?: string } {
  const text = /^[a-z]+:\/\//i.test(typed) ? typed : `http://${typed}`
  // A space some browsers would take, as %20.
  const url = /\s/.test(typed) ? null : parse(text)
  if (!url) return { text: typed, problem: 'That doesn’t read as an address. It should look like http://192.168.1.10:8096.' }
  if (!/^https?:$/.test(url.protocol)) return { text: typed, problem: 'The address has to start with http:// or https://.' }
  const path = url.pathname.replace(/\/web(\/.*)?$/, '').replace(/\/+$/, '')
  const whole = url.origin + path
  if (path) return { text: whole, problem: `ZonTV can’t use an address with a path (${path}). If Jellyfin has a base URL set, clear it under Dashboard, Networking.` }
  return { text: whole, problem: LOCAL.test(whole) ? IN_A_CONTAINER : undefined }
}

for (const block of document.querySelectorAll<HTMLElement>('[data-copy]')) {
  const button = block.querySelector<HTMLButtonElement>('.copy')!
  const word = button.querySelector<HTMLElement>('.copy-word')!
  // Without scripts there is nothing it could do; without https a browser won't let it copy.
  button.hidden = false
  button.setAttribute('aria-label', block.classList.contains('compose') ? 'Copy the file' : 'Copy the command')
  let back = 0
  button.addEventListener('click', async () => {
    const code = block.querySelector('code')!
    let done = true
    try {
      await navigator.clipboard.writeText(code.textContent!)
    } catch {
      // Selected instead: one key away.
      getSelection()?.selectAllChildren(code)
      done = false
    }
    word.textContent = done ? 'Copied' : 'Selected'
    say(done ? 'Copied' : 'Selected. Press Control or Command and C to copy.')
    button.dispatchEvent(new CustomEvent('copied', { bubbles: true }))
    clearTimeout(back)
    back = window.setTimeout(() => (word.textContent = 'Copy'), 2000)
  })
}

/** Said to a screen reader, not shown. */
function say(text: string) {
  let line = document.querySelector<HTMLElement>('#said')
  if (!line) {
    line = Object.assign(document.createElement('p'), { id: 'said', className: 'seen', role: 'status' })
    document.body.append(line)
  }
  line.textContent = text
}

/** The step list beside the guide marks the part being read. */
function steps() {
  const links = [...document.querySelectorAll<HTMLAnchorElement>('.steps a')]
  if (!links.length) return
  const parts = links.map((a) => document.querySelector<HTMLElement>(a.hash)!)
  let waiting = false
  const mark = () => {
    waiting = false
    const line = innerHeight * 0.35
    let at = parts.findLastIndex((part) => part.getBoundingClientRect().top < line)
    // The last parts are short: at the page's foot the one read is the last.
    if (at < 0) at = 0
    links.forEach((a, i) => (i === at ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current')))
  }
  addEventListener('scroll', () => waiting || ((waiting = true), requestAnimationFrame(mark)), { passive: true })
  mark()
}

/** Behind the capsule the page goes dark once it has scrolled past the opening screen, so no words run under it. */
function backing() {
  const header = document.querySelector<HTMLElement>('header[data-over]')
  const screen = document.querySelector<HTMLElement>('.screen')
  if (!header || !screen) return
  const look = () => header.toggleAttribute('data-past', screen.getBoundingClientRect().bottom < 200)
  addEventListener('scroll', look, { passive: true })
  look()
}

/**
 * A silent recording of the app over its still: loaded only near the view, playing only in it.
 * With less motion or less data asked for, the still stays until someone presses Play.
 */
function recording(figure: HTMLElement) {
  const video = figure.querySelector('video')!
  const button = figure.querySelector<HTMLButtonElement>('.loop-button')!
  const word = button.querySelector<HTMLElement>('.loop-word')!
  let wanted = !matchMedia('(prefers-reduced-motion: reduce)').matches && !(navigator as { connection?: { saveData?: boolean } }).connection?.saveData
  let seen = false
  const settle = () => {
    if (wanted && seen) {
      if (!video.src) video.src = (matchMedia('(max-width: 760px)').matches ? narrow : wide)
      // Refused (a phone saving its battery): the still, and Play.
      video.play().catch((e: DOMException) => e.name === 'NotAllowedError' && ((wanted = false), settle()))
    } else video.pause()
    figure.toggleAttribute('data-paused', !wanted)
    word.textContent = wanted ? 'Pause' : 'Play'
  }
  video.muted = true
  video.addEventListener('playing', () => figure.setAttribute('data-playing', ''))
  button.hidden = false
  button.addEventListener('click', () => ((wanted = !wanted), settle()))
  new IntersectionObserver(([entry]) => ((seen = entry!.isIntersecting), settle()), { rootMargin: '200px 0px' }).observe(figure)
  settle()
}
