import { useSyncExternalStore } from 'react'

/** Whether a media query matches, kept in step as it changes (rotation, window moves, input). */
export function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const list = window.matchMedia(query)
      list.addEventListener('change', onChange)
      return () => list.removeEventListener('change', onChange)
    },
    () => window.matchMedia(query).matches,
  )
}

/** A mouse or trackpad: a pointer that is precise and can hover. Phones and tablets are not. */
export const FINE_POINTER = '(hover: hover) and (pointer: fine)'

/** A phone held upright: taller than wide and narrower than the `sm` breakpoint. */
export const PORTRAIT_PHONE = '(orientation: portrait) and (max-width: 639px)'
