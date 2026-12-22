export type Does = 'reload' | 'reloadAll' | 'zoomIn' | 'zoomOut' | 'zoomReset' | 'fullScreen' | 'back' | 'forward' | 'home' | 'settings' | 'quit'

export interface Key {
  type: string
  key: string
  control: boolean
  shift: boolean
  alt: boolean
  meta: boolean
}

/** The keys a browser has on Windows and Linux: there is no menu bar to list them. */
export function keyDoes({ type, key, control, shift, alt, meta }: Key): Does | undefined {
  if (type !== 'keyDown' || meta) return undefined
  const k = key.toLowerCase()
  if (control && !alt) {
    if (k === 'r') return shift ? 'reloadAll' : 'reload'
    if (k === 'f5') return 'reloadAll'
    if (k === '+' || k === '=') return 'zoomIn'
    if (k === '-' || k === '_') return 'zoomOut'
    if (k === '0') return 'zoomReset'
    if (k === ',') return 'settings'
    if (k === 'q' && !shift) return 'quit'
    return undefined
  }
  if (alt && !control && !shift) return k === 'arrowleft' ? 'back' : k === 'arrowright' ? 'forward' : k === 'home' ? 'home' : undefined
  if (control || alt || shift) return undefined
  return k === 'f5' ? 'reload' : k === 'f11' ? 'fullScreen' : undefined
}
