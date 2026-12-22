import type { AuthenticationResult } from '@jellyfin/sdk/lib/generated-client/models'
import { REQUEST_TIMEOUT_MS } from '@zontv/core'
import axios from 'axios'
import { statusOf } from './errors'

/*
 * ZonTV's own accounts, where the server beside this page has them turned on (apps/server,
 * accounts.ts; docs/accounts.md). This browser then holds a key for the device and one for the
 * profile that is open, both ZonTV's, and none of Jellyfin's. Without them everything stays as it
 * was: the app signs in to Jellyfin through the server.
 */

/** The server's answer to a sign-in, with the device's key where the device is new to it. */
export interface OwnSignIn extends AuthenticationResult {
  DeviceKey?: string
}

/** A profile signed in on this device, as the server lists them. */
export interface DeviceProfile {
  id: string
  name: string
  picture?: string
  admin: boolean
  /** Asks for its PIN. */
  pin: boolean
  /** Its sign-in still holds: no password needed. */
  ready: boolean
}

export interface SignedInDevice {
  id: string
  name: string
  since: number
  used: number
  /** This one. */
  here: boolean
  profiles: string[]
}

/** The one server these are for: ZonTV's own, which this page came from. */
const OWN_SERVER = `${typeof location === 'undefined' ? '' : location.origin}/jellyfin`

export const isOwnServer = (serverUrl: string) => serverUrl === OWN_SERVER

/** A key of ZonTV's, not of Jellyfin's. */
export const isOwnKey = (key: string | undefined) => !!key?.startsWith('ztv_')

let asked: Promise<boolean> | undefined

/**
 * Whether the server has accounts of its own turned on. Asked once a visit; a failed ask counts as
 * no this time, and is asked again the next.
 */
export function accountsOffered(serverUrl: string): Promise<boolean> {
  if (!isOwnServer(serverUrl)) return Promise.resolve(false)
  asked ??= axios
    .get<{ app?: string; accounts?: boolean }>('/zontv/health', { timeout: 10_000 })
    .then(({ data }) => data?.app === 'zontv' && data.accounts === true)
    .catch(() => {
      asked = undefined
      return false
    })
  return asked
}

/** What a sign-in carries to be answered in ZonTV's keys. */
export const ownHeaders = (device: string | undefined): Record<string, string> => ({ 'X-ZonTV-Accounts': '1', ...(device ? { 'X-ZonTV-Device': device } : {}) })

/** Who asks: the app's own header (with the profile's key where one is open), and the device's key. */
export interface Asker {
  header: string
  device?: string
}

async function ask<T>(method: 'get' | 'post', path: string, { header, device }: Asker, data?: unknown): Promise<T> {
  const headers = { Authorization: header, ...(device ? { 'X-ZonTV-Device': device } : {}) }
  return (await axios.request<T>({ method, url: `/zontv/account/${path}`, headers, data, timeout: REQUEST_TIMEOUT_MS })).data
}

let listing: Promise<{ profiles?: DeviceProfile[] }> | undefined

/**
 * One of this device's profiles as the server has it. It says it for all of them at once: asked
 * about several together, it is one request. A profile whose sign-in is over fails as Jellyfin's
 * would (401).
 */
export async function deviceProfile(who: Asker, id: string): Promise<DeviceProfile> {
  listing ??= ask<{ profiles?: DeviceProfile[] }>('get', 'profiles', who).finally(() => (listing = undefined))
  const profile = (await listing).profiles?.find((p) => p.id === id)
  if (!profile?.ready) throw Object.assign(new Error('signed out'), { response: { status: 401 } })
  return profile
}

/** Why a profile didn't open. `wrongPin`: with how many tries are left, or how long to wait after the last. */
export type OpenRefusal = { why: 'pin' } | { why: 'wrongPin'; waitMs?: number } | { why: 'wait'; waitMs: number } | { why: 'password' } | { why: 'refused' }

/** Opens a profile of this device: its sign-in, or why not. Throws where the server gave no answer. */
export async function openOnDevice(who: Asker, profile: string, pin?: string): Promise<OwnSignIn | OpenRefusal> {
  try {
    return await ask<OwnSignIn>('post', 'open', who, { profile, pin })
  } catch (error) {
    const said = (error as { response?: { data?: { needs?: string; waitMs?: number; triesLeft?: number } } }).response?.data
    switch (statusOf(error)) {
      case 429:
        return { why: 'wait', waitMs: said?.waitMs ?? 60_000 }
      case 403:
        if (said?.needs === 'pin') return pin ? { why: 'wrongPin', waitMs: said.waitMs } : { why: 'pin' }
        return said?.needs === 'password' ? { why: 'password' } : { why: 'refused' }
      // The device, or this profile on it, isn't signed in any more.
      case 401:
      case 404:
        return { why: 'password' }
      default:
        throw error
    }
  }
}

export const isRefusal = (answer: OwnSignIn | OpenRefusal): answer is OpenRefusal => 'why' in answer

/** This profile's sign-in from before, for one of ZonTV's; `open` where it is watching now. */
export const moveIn = (who: Asker, open: boolean) => ask<OwnSignIn>('post', 'move-in', who, { open })
/** Puts the open profile down; it stays signed in on the device. */
export const closeProfile = (who: Asker) => ask<void>('post', 'close', who)
export const removeFromDevice = (who: Asker, profile: string) => ask<void>('post', 'remove', who, { profile })
export const setOwnPin = (who: Asker, pin: string | null) => ask<void>('post', 'pin', who, { pin })
export const signedInDevices = async (who: Asker) => (await ask<{ devices: SignedInDevice[] }>('get', 'devices', who)).devices
export const endDevice = (who: Asker, device: string) => ask<void>('post', 'devices/end', who, { device })
