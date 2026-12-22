/**
 * The spacing every page shares. The top clears the fixed header; on a phone a list page starts
 * higher, so its posters begin on the first screen. The foot clears the phone's tab bar, which
 * has its height kept free (--bottom-nav-h in index.css, zero where the bar is hidden), and leaves room
 * after the last row.
 */
export const PAGE_TOP = 'pt-24 sm:pt-32'
export const PAGE_FOOT = 'pb-[calc(var(--bottom-nav-h)+2rem)] md:pb-24'

/**
 * A progress bar flush along a tile's bottom edge (a title's, a session's on the server page): a
 * square 4px bar on a dark track, no field material.
 */
export const FLUSH_PROGRESS =
  'absolute inset-x-0 bottom-0 block [&_[data-slot=progress-indicator]]:rounded-none [&_[data-slot=progress-track]]:h-1 [&_[data-slot=progress-track]]:rounded-none [&_[data-slot=progress-track]]:border-0 [&_[data-slot=progress-track]]:bg-black/50 [&_[data-slot=progress-track]]:shadow-none'
