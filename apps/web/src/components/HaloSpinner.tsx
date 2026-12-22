import type { CSSProperties } from 'react'

/** The spinner's size, and its ring's width a fraction of it. */
const SIZE = 44

/**
 * The loading spinner for whole screens (the player, joining a party): a ring that fades in to a
 * bright head, turning (index.css), in the current ink. Without a `label` it is decoration, for a
 * status said in words beside it.
 */
export function HaloSpinner({ label }: { label?: string }) {
  return (
    <span
      role={label ? 'status' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      className="halo-spinner"
      style={{ width: SIZE, height: SIZE, '--halo-width': `${SIZE * 0.07}px` } as CSSProperties}
    />
  )
}
