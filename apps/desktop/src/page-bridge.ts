import { ipcRenderer, webFrame } from 'electron'
import type { PageSays } from './messages.ts'

/**
 * What the window needs from the server's page and the page from the window. It runs beside the
 * page's own scripts, in a world of its own: nothing of it is there for the page to use.
 *
 * The page's side of it is small: `--window-controls` and `--window-controls-end` on <html> are the
 * room to leave at the top left and the top right (apps/web/src/index.css), and the player's
 * `data-idle` says its controls are gone. apps/macos does the same (PageScript.swift).
 */
interface ControlsOverlay extends EventTarget {
  visible: boolean
  getTitlebarAreaRect: () => DOMRect
}
const overlay = (navigator as Navigator & { windowControlsOverlay?: ControlsOverlay }).windowControlsOverlay

const say = (what: PageSays) => ipcRenderer.send('page:says', what)

/** Air between the window's buttons and what stands beside them. */
const AIR = 16
/** The top of the page stands in for the title bar it covers. */
const TITLE_BAR = 52
const CONTROL =
  'a, button, input, textarea, select, label, summary, iframe, [contenteditable], [role=button], [role=link], [role=menuitem], [role=slider], [role=dialog], [role=menu], [role=listbox]'

webFrame.insertCSS(`
  [data-window-drag] { position: fixed; inset: 0 0 auto; height: ${TITLE_BAR}px; pointer-events: none; -webkit-app-region: drag }
  :is(${CONTROL}) { -webkit-app-region: no-drag }
`)

/** <html> is there a moment after this script. */
function withRoot(then: (html: HTMLElement) => void) {
  if (document.documentElement) return then(document.documentElement)
  new MutationObserver((_, watch) => {
    if (!document.documentElement) return
    watch.disconnect()
    then(document.documentElement)
  }).observe(document, { childList: true })
}

withRoot((html) => {
  let whole = false
  const room = () => {
    // In full screen the buttons are gone, though on Windows their place is still named.
    const free = overlay?.visible && !whole ? overlay.getTitlebarAreaRect() : undefined
    const reach = (px: number) => `${px > 1 ? Math.ceil(px) + AIR : 0}px`
    html.style.setProperty('--window-controls', reach(free ? free.left : 0))
    html.style.setProperty('--window-controls-end', reach(free ? innerWidth - free.right : 0))
  }
  room()
  overlay?.addEventListener('geometrychange', room)
  ipcRenderer.on('page:whole', (_, is: unknown) => {
    whole = is === true
    room()
  })
  addEventListener('resize', room)

  // First in the page, so every control after it is taken out of what drags.
  const strip = document.createElement('div')
  strip.dataset.windowDrag = ''
  strip.setAttribute('aria-hidden', 'true')
  html.prepend(strip)

  // Looked for on a timer: a covered window gets no animation frames.
  const look = setInterval(() => {
    if (!document.getElementById('root')?.childElementCount) return
    clearInterval(look)
    setTimeout(() => say('painted'), 60)
  }, 30)

  // The player hides its controls while it plays: the window's buttons go with them, and the strip,
  // which would keep the pointer's moves from the player. An idle player that is left goes without
  // saying so, hence the look now and then while it is idle.
  const idle = () => !!document.querySelector('[data-slot=video-player][data-idle]')
  let hidden = false
  let watch: ReturnType<typeof setInterval>
  const update = () => {
    if (idle() === hidden) return
    hidden = !hidden
    clearInterval(watch)
    if (hidden) watch = setInterval(update, 500)
    strip.hidden = hidden
    say(hidden ? 'controlsHidden' : 'controlsShown')
  }
  new MutationObserver(update).observe(document, { attributes: true, attributeFilter: ['data-idle'], subtree: true })
})
