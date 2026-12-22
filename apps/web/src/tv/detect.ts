/**
 * Whether ZonTV runs as the TV app: on a TV's own browser engine (LG webOS, Samsung Tizen and the
 * like), or forced either way with `?tv=1` / `?tv=0`, which stays for the next visits.
 *
 * Read once at start: the TV app and the web app are two layouts of the same routes, and one
 * screen never turns into the other while it runs.
 */
const KEY = 'zontv.tv'

function read(): boolean {
  try {
    const asked = new URLSearchParams(location.search).get('tv')
    if (asked === '1' || asked === '0') localStorage.setItem(KEY, asked)
    const kept = localStorage.getItem(KEY)
    if (kept === '1' || kept === '0') return kept === '1'
  } catch {
    // No storage (a private window): only the engine decides.
  }
  return /web0s|webos|netcast|tizen|smart-?tv|hbbtv|appletv|crkey|aft[a-z]/i.test(navigator.userAgent)
}

export const isTv = read()

/**
 * The TV app ZonTV was opened by, not the TV's browser: LG's (apps/webos, `?app=webos`), the one
 * for Fire TV and Android TV (apps/androidtv, `?app=android`), or the one for the Fire TVs that run
 * Vega OS (apps/vega, `?app=vega`). Kept for the session, as the app's
 * later pages no longer carry it. In an app, Back is a key alone (no step back in the history), and
 * at the first page it asks whether to leave (exit.ts, where each hands back to its TV).
 */
type TvApp = 'webos' | 'android' | 'vega'
const isTvApp = (name: string | null): name is TvApp => name === 'webos' || name === 'android' || name === 'vega'
function readApp(): TvApp | undefined {
  const asked = new URLSearchParams(location.search).get('app')
  try {
    if (isTvApp(asked)) sessionStorage.setItem('zontv.app', asked)
    const kept = sessionStorage.getItem('zontv.app')
    return isTvApp(kept) ? kept : undefined
  } catch {
    return undefined
  }
}
export const tvApp = readApp()
export const inTvApp = tvApp !== undefined
/** One of the two for Fire TV and the like: a small box, and an app that listens (androidApp.ts). */
export const boxApp = tvApp === 'android' || tvApp === 'vega'

/**
 * Whether this TV's own decoder stops at 1080p (the HD Fire TV sticks): the Android app asks the
 * device and says so (`?hd=1`). Its web view claims 4K all the same. Kept for the session, as the app is.
 * On Vega OS an app has nothing to ask: the one HD stick there is known by its model.
 */
function readHdOnly(): boolean {
  if (/\bAFTCL001\b/.test(navigator.userAgent)) return true
  try {
    if (tvApp && new URLSearchParams(location.search).get('hd') === '1') sessionStorage.setItem('zontv.hd', '1')
    return sessionStorage.getItem('zontv.hd') === '1'
  } catch {
    return false
  }
}
export const hdOnly = readHdOnly()

if (isTv) document.documentElement.classList.add('tv')

/**
 * A TV whose chip is weak (LG webOS, Samsung Tizen, Fire TV, whose models are all called AFT…, and
 * other TV browsers; every box the Fire TV apps run on, as most are small sticks): lighter effects there
 * (tv.css `html.tv-lite`, the bar's glass). Measured on the LG: full-screen blur took up to 74 ms a
 * frame, animated shadows and filters made half a row's frames late. Strong boxes (Apple TV, a PC
 * with ?tv=1) keep the full ones. `?lite=1` / `?lite=0` forces it, kept for the next visits.
 */
function readLite(): boolean {
  try {
    const asked = new URLSearchParams(location.search).get('lite')
    if (asked === '1' || asked === '0') localStorage.setItem('zontv.tv.lite', asked)
    const kept = localStorage.getItem('zontv.tv.lite')
    if (kept === '1' || kept === '0') return kept === '1'
  } catch {
    // No storage: the engine decides.
  }
  return boxApp || /web0s|webos|netcast|tizen|smart-?tv|hbbtv|\baft[a-z]/i.test(navigator.userAgent)
}
export const isTvLite = isTv && readLite()
if (isTvLite) document.documentElement.classList.add('tv-lite')

/**
 * The TV layout is drawn for a 1920×1080 screen. A TV's browser often says 1280×720 (or 3840×2160
 * on some): the whole page is zoomed to fit, so it looks the same on every one, rather than too
 * big and with the rows below the screen.
 */
const DESIGN_WIDTH = 1920
const DESIGN_HEIGHT = 1080

function fit() {
  const scale = Math.min(innerWidth / DESIGN_WIDTH, innerHeight / DESIGN_HEIGHT)
  document.documentElement.style.zoom = Math.abs(scale - 1) < 0.01 ? '' : String(scale)
}

// The Android app's web view says 960 wide on every TV, and styles for wider screens would be missing,
// zoomed or not: it takes the width asked for, as a phone's browser does (others pass over it).
if (tvApp === 'android') document.querySelector('meta[name="viewport"]')?.setAttribute('content', `width=${DESIGN_WIDTH}`)

if (isTv) {
  fit()
  addEventListener('resize', fit)
}
