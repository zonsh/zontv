/**
 * What the remote's Back does, as Apple asks of every app: one step out at a time, and from the
 * first screen out of the app, which tvOS does itself when nothing here takes the press.
 */

/** Where the focus is on a page under the menu bar. */
export type Zone = 'bar' | 'top' | 'rows'

/** `leave`: not ours, tvOS goes to its home screen. */
export type PageBack = 'toTop' | 'toBar' | 'toHome' | 'leave'

export function pageBack({ zone, home, hasTop }: { zone: Zone; home: boolean; hasTop: boolean }): PageBack {
  if (zone === 'rows' && hasTop) return 'toTop'
  if (zone !== 'bar') return 'toBar'
  return home ? 'leave' : 'toHome'
}

export type PlayerBack = 'closePanel' | 'hideControls' | 'close'

/** In the player: a panel first, then the controls, and then the player. */
export function playerBack({ panel, controls }: { panel: boolean; controls: boolean }): PlayerBack {
  return panel ? 'closePanel' : controls ? 'hideControls' : 'close'
}
