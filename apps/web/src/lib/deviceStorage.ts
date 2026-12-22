/**
 * Settings kept on this device only (its volume, its quality), where storage is allowed. Storage
 * can be missing or refuse (a private window, blocked site data, a full quota): every read here
 * then finds nothing and every write is forgotten, and nothing else changes.
 */

// Per device: what suits this screen and this room.
export const VOLUME_KEY = 'zontv.volume'
export const QUALITY_KEY = 'zontv.quality'

/** Which storage: this browser's (the default), or this tab's own (`tab`), gone with the tab. */
type Which = () => Storage

const local: Which = () => localStorage
export const tab: Which = () => sessionStorage

/** Whether this storage can be read at all (it throws in some private windows, or with site data blocked). */
export function storageWorks(storage: Which = local): boolean {
  try {
    storage().getItem('')
    return true
  } catch {
    return false
  }
}

export function stored(key: string, storage: Which = local): string | undefined {
  try {
    return storage().getItem(key) ?? undefined
  } catch {
    return undefined
  }
}

export function store(key: string, value: string, storage: Which = local) {
  try {
    storage().setItem(key, value)
  } catch {
    // Without storage it isn't remembered; nothing else changes.
  }
}

export function forget(key: string, storage: Which = local) {
  try {
    storage().removeItem(key)
  } catch {
    // Nothing kept to forget.
  }
}

/** A value kept with storeJson; undefined when there is none, or it can't be read. */
export function storedJson<T>(key: string, storage: Which = local): T | undefined {
  const text = stored(key, storage)
  if (text == null) return undefined
  try {
    return JSON.parse(text) as T
  } catch {
    return undefined
  }
}

export function storeJson(key: string, value: unknown, storage: Which = local) {
  store(key, JSON.stringify(value), storage)
}
