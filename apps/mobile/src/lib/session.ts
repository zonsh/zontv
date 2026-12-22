import { Jellyfin, type Api } from '@jellyfin/sdk'
import type { AuthenticationResult } from '@jellyfin/sdk/lib/generated-client/models'
import AsyncStorage from '@react-native-async-storage/async-storage'
import {
  isProfileLanguage,
  REQUEST_TIMEOUT_MS,
  sessionOf,
  signInProblem,
  triesLeft,
  withLanguage,
  withoutCurrent,
  withSignIn,
  wrongPasswordCount,
  type Profile,
  type Session,
  type SignedIn,
  type SignInProblem,
  type Viewer,
  type WrongPasswords,
} from '@zontv/core'
import Constants from 'expo-constants'
import { randomUUID } from 'expo-crypto'
import * as SecureStore from 'expo-secure-store'
import { Platform } from 'react-native'
import { create } from 'zustand'
import { createJSONStorage, persist, type StateStorage } from 'zustand/middleware'
import { usePicked } from './picked'

/** A server the sign-in offers already filled in: only in a build made for one household. */
export const DEFAULT_SERVER = process.env.EXPO_PUBLIC_ZONTV_SERVER ?? ''

/** The sign-in is a key to the whole library: kept in the device's keychain, not plain storage. */
const keychain: StateStorage = {
  getItem: (name) => SecureStore.getItemAsync(name),
  setItem: (name, value) => SecureStore.setItemAsync(name, value),
  removeItem: (name) => SecureStore.deleteItemAsync(name),
}

/** Who is signed in (core's). A LAN address found at home would sit beside its `remote` (the README's "Not yet"). */
interface Stored extends SignedIn {
  /** This install's own id: the server lists each device once, and ends its streams by it. */
  deviceId: string
}

interface SessionState extends Stored {
  /** The current profile with its server: derived from the rest, kept here so it's read without work. */
  session: Session | null
  /** Whether the keychain has been read yet: until then, nobody is known to be signed in or out. */
  ready: boolean
  /** Ended by the server (a 401): the sign-in screen says so. */
  endedBy: 'server' | null
}

/** The stored shape before profiles: one session with its server. */
interface StoredV0 {
  session?: { serverUrl: string; userId: string; userName: string; accessToken: string } | null
  deviceId?: string
}

export const useSession = create<SessionState>()(
  persist(
    (): SessionState => ({ server: null, profiles: [], current: null, deviceId: randomUUID(), session: null, ready: false, endedBy: null }),
    {
      name: 'zontv.session',
      version: 1,
      storage: createJSONStorage(() => keychain),
      partialize: ({ server, profiles, current, deviceId }): Stored => ({ server, profiles, current, deviceId }),
      migrate: (stored, version) => {
        if (version === 0) {
          const { session, deviceId } = (stored ?? {}) as StoredV0
          return {
            server: session ? { remote: session.serverUrl } : null,
            profiles: session ? [{ userId: session.userId, userName: session.userName, accessToken: session.accessToken }] : [],
            current: session?.userId ?? null,
            deviceId: deviceId ?? randomUUID(),
          } satisfies Stored
        }
        return stored as Stored
      },
      merge: (stored, current): SessionState => {
        const merged = { ...current, ...(stored as Stored) }
        return { ...merged, session: sessionOf(merged) }
      },
      onRehydrateStorage: () => () => useSession.setState({ ready: true }),
    },
  ),
)

function update(change: Partial<Stored> & Partial<Pick<SessionState, 'endedBy'>>) {
  useSession.setState((state) => {
    const next = { ...state, ...change }
    return { ...change, session: sessionOf(next) }
  })
}

function jellyfin(): Jellyfin {
  return new Jellyfin({
    // app.json's version, the one place it's set: the server's dashboard lists the app by it.
    clientInfo: { name: 'ZonTV', version: Constants.expoConfig?.version ?? '0.0.0' },
    deviceInfo: { name: `ZonTV ${Platform.OS === 'ios' ? (Platform.isPad ? 'iPad' : 'iPhone') : 'Android'}`, id: useSession.getState().deviceId },
  })
}

let requests: Api['axiosInstance'] | undefined

/**
 * The API for a server, with a deadline on every request (core's REQUEST_TIMEOUT_MS): made from
 * the SDK's own axios, which has none.
 */
export function createApi(serverUrl: string, accessToken?: string): Api {
  const client = jellyfin()
  requests ??= client.createApi(serverUrl).axiosInstance.create({ timeout: REQUEST_TIMEOUT_MS })
  return client.createApi(serverUrl, accessToken, requests)
}

let cached: { key: string; api: Api } | undefined

/** The signed-in server's API, as the current profile. */
export function getApi(): Api {
  const session = useSession.getState().session
  if (!session) throw new Error('Not signed in')
  const key = `${session.serverUrl}|${session.accessToken}`
  if (cached?.key !== key) cached = { key, api: createApi(session.serverUrl, session.accessToken) }
  return cached.api
}

/** Who asks, for core's functions. */
export function viewer(): Viewer {
  const session = useSession.getState().session
  if (!session) throw new Error('Not signed in')
  return { api: getApi(), userId: session.userId }
}

/**
 * Why a sign-in failed, as core sorts it (signInProblem), for the sign-in screen to say; after a
 * wrong password, how many more the account takes before the server locks it (core's triesLeft).
 */
export class SignInError extends Error {
  readonly reason: SignInProblem
  readonly triesLeft?: number
  constructor(reason: SignInProblem, triesLeft?: number) {
    super(reason)
    this.reason = reason
    this.triesLeft = triesLeft
  }
}

/** Wrong passwords typed on this device, counted toward the server's lockout (core's rule, as on the web). */
const WRONG_PASSWORDS_KEY = 'zontv.wrongPasswords'

async function wrongPasswords(): Promise<WrongPasswords | undefined> {
  try {
    const text = await AsyncStorage.getItem(WRONG_PASSWORDS_KEY)
    return text ? (JSON.parse(text) as WrongPasswords) : undefined
  } catch {
    return undefined
  }
}

/** Counts a sign-in's password, right or wrong, and gives the record as it is now. */
async function countWrongPassword(server: string, username: string, wrong: boolean): Promise<WrongPasswords> {
  const record = wrongPasswordCount(await wrongPasswords(), server, username, wrong)
  // Not kept is only a count off by one: the sign-in goes on.
  await AsyncStorage.setItem(WRONG_PASSWORDS_KEY, JSON.stringify(record)).catch(() => undefined)
  return record
}

/** Keeps a sign-in the server gave (a password's, or Quick Connect's) and takes it as the current profile. */
export function adopt(remote: string, { AccessToken, User }: AuthenticationResult): void {
  if (!AccessToken || !User?.Id) throw new SignInError('wrongPassword')
  const profile: Profile = { userId: User.Id, userName: User.Name ?? '', accessToken: AccessToken }
  // Whoever just signed in has said who they are.
  usePicked.setState({ picked: true, ask: false })
  // The profile's language follows from the root layout, which reads it whenever the profile changes.
  update({ ...withSignIn(useSession.getState(), remote, profile), endedBy: null })
}

/** `remote`: the server as core's findServer found it. */
export async function signIn(remote: string, username: string, password: string): Promise<void> {
  try {
    const { data } = await createApi(remote).authenticateUserByName(username, password)
    void countWrongPassword(remote, username, false)
    adopt(remote, data)
  } catch (error) {
    if (error instanceof SignInError) throw error
    const problem = signInProblem(error)
    // Only the server's own "wrong password" (401) counts toward its lockout.
    if (problem !== 'wrongPassword') throw new SignInError(problem)
    throw new SignInError(problem, triesLeft(await countWrongPassword(remote, username, true), remote, username))
  }
}

/** Another of the profiles signed in here. */
export const switchTo = (userId: string): void => update({ current: userId, endedBy: null })

/**
 * Keeps the language read from a profile's ZonTV settings (library.ts's loadProfileLanguage), if
 * that profile is still the current one.
 */
export function setProfileLanguage(userId: string, language: string | undefined): void {
  const state = useSession.getState()
  if (state.current !== userId) return
  update({ profiles: withLanguage(state.profiles, userId, isProfileLanguage(language) ? language : undefined) })
}

/**
 * The current profile signs out: on the server too, unless the server ended it already (`ended`).
 * With others signed in here it's asked who's watching; with none, the sign-in shows.
 */
export async function signOut({ ended = false }: { ended?: boolean } = {}): Promise<void> {
  const state = useSession.getState()
  const api = state.session && !ended ? getApi() : undefined
  const { profiles, current } = withoutCurrent(state)
  usePicked.setState({ picked: false, ask: !!current })
  update({ profiles, current, endedBy: ended ? 'server' : null })
  await api?.logout().catch(() => {})
}

/**
 * Runs when one profile gives way to another or to nobody (a sign-out, a switch): the query
 * cache empties there, so nobody sees another's progress, not even for a moment.
 */
export function onProfileChange(listener: () => void): () => void {
  return useSession.subscribe((state, before) => {
    if (state.current !== before.current && before.current !== null) listener()
  })
}
