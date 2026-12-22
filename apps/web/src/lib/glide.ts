import type { CSSProperties } from 'react'

/*
 * The shape that glides along a capsule menu, on the TV (tv/TvShell) and in the browser
 * (components/Capsule). It is cut out of a layer as large as the capsule (clip-path), so what the
 * layer shows, a second set of names in dark on white, is seen only through the shape: a letter
 * half under its edge is half dark, half light, never white on white.
 */

/** Where a shape stands in its capsule, from the capsule's two sides. */
export interface Mark {
  left: number
  right: number
  shown: boolean
  /** Glides there; else it comes in where it belongs. */
  glide: boolean
}

export const NOWHERE: Mark = { left: 0, right: 0, shown: false, glide: false }

/** The shape over `link` in `box`. Without a link in there, it fades where it stood. */
export function markOver(link: Element | null, box: HTMLElement, was: Mark, glide = was.shown): Mark {
  if (!(link instanceof HTMLElement) || !box.contains(link)) return { ...was, shown: false }
  return { left: link.offsetLeft, right: box.offsetWidth - link.offsetLeft - link.offsetWidth, shown: true, glide }
}

/** The layer cut to the shape: `inset` from the capsule's top and bottom (its padding), `round` its corners. */
export const cutTo = ({ left, right, shown }: Mark, inset: number, round: number): CSSProperties => ({
  clipPath: `inset(${inset}px ${right}px ${inset}px ${left}px round ${round}px)`,
  opacity: shown ? 1 : 0,
})

export const glideClass = ({ glide }: Mark) =>
  `${glide ? 'transition-[clip-path,opacity]' : 'transition-opacity'} duration-(--duration-glide) ease-(--ease-glide)`
