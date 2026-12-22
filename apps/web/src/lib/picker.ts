import { store, storageWorks, stored, tab } from './deviceStorage'

const KEY = 'zontv.profilePicked'

/**
 * Whether this visit (this tab, until it closes) has said who's watching yet. Without storage it
 * counts as said: the picker would otherwise come back on every page.
 */
export function picked(): boolean {
  return !storageWorks(tab) || stored(KEY, tab) === '1'
}

/** Without storage the picker just won't come back on its own; the menu still opens it. */
export function markPicked(): void {
  store(KEY, '1', tab)
}
