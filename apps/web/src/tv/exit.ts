import { tellApp } from './androidApp'
import { boxApp } from './detect'

/** The TV apps' "Leave ZonTV?" (ExitPrompt.tsx): whether it shows, and what leaving does. */
let open = false
let cameFrom: HTMLElement | null = null
const listeners = new Set<() => void>()
export const set = (next: boolean) => {
  open = next
  listeners.forEach((l) => l())
}

export function askExit() {
  cameFrom = document.activeElement as HTMLElement | null
  set(true)
}

export function leave() {
  if (boxApp) return tellApp('leave')
  window.close()
  // Not closed (an older webOS): to the TV's home, as its Back would.
  const palm = (window as { PalmSystem?: { platformBack?: () => void } }).PalmSystem
  setTimeout(() => palm?.platformBack?.(), 300)
}


export const listen = (l: () => void) => (listeners.add(l), () => void listeners.delete(l))
export const shownNow = () => open
/** Staying: closed, and where the focus was. */
export function stayed(): HTMLElement | null {
  set(false)
  return cameFrom
}
