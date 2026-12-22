import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { config } from './config.ts'

/**
 * What the ZonTV server keeps of its own (Jellyfin keeps the rest): one small file, written whole
 * and only readable by its owner, as it holds the push keys.
 */
export interface Subscription {
  userId: string
  endpoint: string
  keys: { p256dh: string; auth: string }
  added: string
  /** The address ZonTV was open at when this browser subscribed (https, as push needs). */
  origin?: string
}

export interface State {
  vapid?: { publicKey: string; privateKey: string }
  subscriptions: Subscription[]
  /** Episodes already told about (or there before the watch began), newest last. */
  seenEpisodes: string[]
}

let state: State | undefined

export function load(): State {
  if (state) return state
  try {
    state = { subscriptions: [], seenEpisodes: [], ...(JSON.parse(readFileSync(config.stateFile, 'utf8')) as Partial<State>) }
  } catch {
    state = { subscriptions: [], seenEpisodes: [] }
  }
  return state
}

export function save(): void {
  if (!state) return
  mkdirSync(dirname(config.stateFile), { recursive: true })
  writeFileSync(`${config.stateFile}.tmp`, JSON.stringify(state), { mode: 0o600 })
  renameSync(`${config.stateFile}.tmp`, config.stateFile)
}
