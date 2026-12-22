import { useCallback, useEffect, useRef } from 'react'
import { useT } from '../i18n'
import { ARROWS, isBack, move, useBack, type Direction } from './spatial'

const PLAYER = '[data-slot="video-player"]'
/** Opened in the player (audio and subtitles, quality, episodes): its own keys, Back closes it. */
const OPEN = '[role="menu"], [role="listbox"], [role="dialog"], [role="alertdialog"]'

/**
 * The player on a TV remote, as people know it from every streaming app:
 * - with nothing chosen in the controls, OK plays and pauses, Left and Right go back and forward
 *   10 seconds, Up and Down bring the controls and go into them;
 * - in the controls the arrows move between them (on the timeline, Left and Right seek);
 * - Back puts the controls away where they show (paused too, as Netflix does), and leaves the
 *   player where nothing shows; any other key brings them back;
 * - the remote's own play, pause, fast-forward, rewind and stop keys do what they say.
 *
 * zon/ui's player has the keyboard's keys for all of this (K, J, L); the remote's are passed on
 * to it as those.
 */
/** Set on the player while Back has put its controls away (tv.css hides them); any key undoes it. */
const AWAY = 'tvHudAway'
/** How long the controls stay without a key while it plays. */
const HUD_IDLE_MS = 5000
const away = (root: HTMLElement | null) => !!root && root.dataset[AWAY] === ''
/** The controls on screen: not hidden for a while of watching (the player's data-idle), nor put away. */
const showing = (root: HTMLElement | null) => !!root && !root.hasAttribute('data-idle') && !away(root)
function putAway(root: HTMLElement) {
  root.dataset[AWAY] = ''
  root.focus({ preventScroll: true })
}

/** The item nearest `from` that way among a menu's items: across its columns as well as down them. */
function nearestItem(from: HTMLElement, dir: Direction, items: HTMLElement[]) {
  const a = from.getBoundingClientRect()
  let best: HTMLElement | undefined
  let bestScore = Infinity
  for (const el of items) {
    if (el === from) continue
    const b = el.getBoundingClientRect()
    if (!b.width || !b.height) continue
    const dx = b.left + b.width / 2 - (a.left + a.width / 2)
    const dy = b.top + b.height / 2 - (a.top + a.height / 2)
    const along = dir === 'left' ? -dx : dir === 'right' ? dx : dir === 'up' ? -dy : dy
    const across = dir === 'left' || dir === 'right' ? Math.abs(dy) : Math.abs(dx)
    if (along <= 1) continue
    const score = along + across * 2
    if (score < bestScore) {
      best = el
      bestScore = score
    }
  }
  return best
}

/**
 * The remote in a menu opened from the controls (audio and subtitles, quality, speed, episodes):
 * the arrows go to the nearest item on screen, so Right reaches the subtitles beside the audio.
 * (Back is the player's Back handler's.) Returns whether it took the key.
 */
function inMenu(e: KeyboardEvent, active: HTMLElement) {
  const menu = active.closest<HTMLElement>('[role="menu"]')
  if (!menu) return false
  const dir = ARROWS[e.key]
  if (dir) {
    const items = [...menu.querySelectorAll<HTMLElement>('[role^="menuitem"]:not([aria-disabled="true"])')]
    nearestItem(active, dir, items)?.focus()
    return true
  }
  return false
}

/** Back in an open menu: out of the season list to the episodes, else the menu closes. */
function menuBack(active: HTMLElement, seasonsLabel: string) {
  const menu = active.closest<HTMLElement>('[role="menu"]')
  // The season list stands in the episodes' place: choosing the season shown goes back to them.
  const label = menu?.querySelector('[data-slot="menu-group-label"]')?.textContent
  if (menu && label === seasonsLabel && !menu.querySelector('[role="menuitem"]')) {
    menu.querySelector<HTMLElement>('[role="menuitemradio"][aria-checked="true"]')?.click()
    return
  }
  // Closed as Escape closes it; the focus goes back to its button.
  active.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', keyCode: 27, bubbles: true, cancelable: true }))
}

export function usePlayerRemote(enabled: boolean, leaveNow: () => void) {
  const seasonsLabel = useT().player.controls.seasons
  // The player's own leave, current on each render: the keys are set up once.
  const latest = useRef(leaveNow)
  useEffect(() => {
    latest.current = leaveNow
  })
  const leave = useCallback(() => latest.current(), [])
  // Back, a step at a time: the season list to the episodes, a menu closed, the controls put away
  // (paused too, as Netflix does), and only then out of the player. Asked before anything else.
  useBack(
    useCallback(() => {
      const root = document.querySelector<HTMLElement>(PLAYER)
      const active = document.activeElement instanceof HTMLElement ? document.activeElement : null
      if (active?.closest(OPEN)) return menuBack(active, seasonsLabel), true
      if (root && showing(root)) return putAway(root), true
      leave()
      return 'left'
    }, [leave, seasonsLabel]),
    enabled,
    true,
  )

  useEffect(() => {
    if (!enabled) return
    const player = () => document.querySelector<HTMLElement>(PLAYER)
    const send = (key: string) => player()?.dispatchEvent(new KeyboardEvent('keydown', { key, code: `Key${key.toUpperCase()}`, bubbles: true, cancelable: true }))
    const video = () => player()?.querySelector('video')

    // The controls go by themselves after a few seconds without a key while it plays, as on every
    // streaming app. zon/ui's player keeps them while one has the keyboard's focus (right at a
    // desk), and on a TV one always has it once a key was pressed. Paused, or with a menu open,
    // they stay; any key brings them back (put away as Back puts them).
    let idle = 0
    const rest = () => {
      clearTimeout(idle)
      idle = window.setTimeout(() => {
        const root = player()
        if (!root || !root.hasAttribute('data-playing') || document.querySelector(OPEN) || !showing(root)) return rest()
        putAway(root)
      }, HUD_IDLE_MS)
    }
    rest()

    const onKey = (e: KeyboardEvent) => {
      // The keys passed on to the player come through here too.
      if (!e.isTrusted) return
      rest()
      const root = player()
      if (!root) return
      const active = document.activeElement instanceof HTMLElement ? document.activeElement : null
      const take = () => {
        e.preventDefault()
        e.stopPropagation()
      }
      if (active?.closest(OPEN)) {
        if (inMenu(e, active)) take()
        return
      }
      // Put away by Back: any other key brings the controls back, and does what it does.
      if (away(root) && !isBack(e)) delete root.dataset[AWAY]
      // The remote's media keys: webOS's codes, and the standard names elsewhere.
      const media = e.key
      if (e.keyCode === 10252 || media === 'MediaPlayPause') return take(), send('k')
      if (e.keyCode === 415 || media === 'MediaPlay') return take(), video()?.paused && send('k')
      if (e.keyCode === 19 || media === 'MediaPause') return take(), video()?.paused === false && send('k')
      if (e.keyCode === 417 || media === 'MediaFastForward' || media === 'MediaTrackNext') return take(), send('l')
      if (e.keyCode === 412 || media === 'MediaRewind' || media === 'MediaTrackPrevious') return take(), send('j')
      if (e.keyCode === 413 || media === 'MediaStop') return take(), leave()

      const dir = ARROWS[e.key]
      const inControls = !!active && active !== root && root.contains(active)
      if (!inControls) {
        // OK over an intro or recap skips it, as on every streaming app; otherwise it plays or pauses.
        const skip = root.querySelector<HTMLElement>('[data-slot="video-player-segment"]:not([data-hidden]) button')
        if (e.key === 'Enter') return take(), skip ? skip.click() : send('k')
        if (dir === 'left' || dir === 'right') return take(), send(dir === 'left' ? 'j' : 'l')
        if (dir === 'up' || dir === 'down') {
          take()
          // Into the controls at Play: the one most often wanted next. Without controls (an error,
          // say), whatever there is to press.
          const play = root.querySelector<HTMLElement>('[data-slot="video-player-buttons"] button') ?? root.querySelector<HTMLElement>('[data-slot="video-player-controls"] button')
          if (play) play.focus({ preventScroll: true })
          else move(dir, root)
        }
        // Back: the page's own (leaves the player).
        return
      }
      // A menu opened with OK: the episodes open on the one playing, not on their season's header.
      if (e.key === 'Enter' && active.getAttribute('aria-haspopup') === 'menu') {
        let tries = 0
        const onPlaying = () => {
          const playing = document.querySelector('[role="menu"] [data-current]')
          const item = playing?.closest<HTMLElement>('[role^="menuitem"]') ?? (playing instanceof HTMLElement && playing.matches('[role^="menuitem"]') ? playing : null)
          if (item) item.focus()
          else if (++tries < 20) requestAnimationFrame(onPlaying)
        }
        requestAnimationFrame(onPlaying)
        return
      }
      if (!dir) return
      // On the timeline, Left and Right are its own: they seek.
      if (active.matches('[role="slider"]') && (dir === 'left' || dir === 'right')) return
      take()
      move(dir, root)
    }

    // The player has the focus from the start: its keys work at once, with nothing chosen.
    const settle = new MutationObserver(() => {
      const root = player()
      if (!root) return
      if (!root.contains(document.activeElement)) root.focus({ preventScroll: true })
      settle.disconnect()
    })
    settle.observe(document.body, { childList: true, subtree: true })
    window.addEventListener('keydown', onKey, true)
    return () => {
      clearTimeout(idle)
      settle.disconnect()
      window.removeEventListener('keydown', onKey, true)
    }
  }, [enabled, leave, seasonsLabel])
}
