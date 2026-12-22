import { boxApp } from './detect'

/**
 * Talking to the Fire TV and Android TV app (apps/androidtv), or its sibling for Vega OS (apps/vega),
 * whose web view shows this page. The app puts `zontvApp` on pages of the viewer's own server only,
 * and listens to the words below; it says nothing back. Its Back key arrives as a key press (`GoBack`).
 */
type Word =
  /** Close the app. */
  | 'leave'
  /** Ask for another server's address. */
  | 'address'
  /** A film or episode plays: the screen stays on (Vega sees to it itself). Then no longer. */
  | 'playing'
  | 'idle'

export function tellApp(word: Word) {
  ;(window as { zontvApp?: { postMessage: (word: Word) => void } }).zontvApp?.postMessage(word)
}

const inPlayer = (el: Element) => !!el.closest('[data-slot="video-player"]')

/**
 * What the app can't see for itself: whether the player plays (a preview clip is no reason to keep
 * the screen on), and that a clip stops while another app is in front. The player stops itself (Player.tsx).
 */
function install() {
  const known = new WeakSet<HTMLVideoElement>()
  const playing = new Set<HTMLVideoElement>()
  const stopped = () => playing.size || tellApp('idle')
  // 'playing' doesn't bubble: caught on its way down. The end is asked of the element itself, as a
  // player that has left the page still says it paused, but only there.
  document.addEventListener(
    'playing',
    ({ target: el }) => {
      if (!(el instanceof HTMLVideoElement) || !inPlayer(el)) return
      playing.add(el)
      tellApp('playing')
      if (known.has(el)) return
      known.add(el)
      for (const end of ['pause', 'ended', 'emptied', 'error']) el.addEventListener(end, () => playing.delete(el) && stopped())
    },
    true,
  )

  let clips: HTMLVideoElement[] = []
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      clips = [...document.querySelectorAll('video')].filter((v) => !v.paused && !inPlayer(v))
      clips.forEach((v) => v.pause())
    } else {
      clips.filter((v) => v.isConnected).forEach((v) => void v.play().catch(() => undefined))
      clips = []
    }
  })
}

if (boxApp) install()
