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
import { create } from 'zustand'
import { createJSONStorage, persist, type StateStorage } from 'zustand/middleware'
import { usePicked } from './picked'

/**
 * Who is signed in on this Apple TV, and to which server. The rules are core's (signedIn.ts,
 * signIn.ts), as the phone app's; this keeps them in the keychain and talks to the server.
 */

/** The sign-in is a key to the whole library: in the keychain, which tvOS keeps, unlike an app's files. */
const keychain: StateStorage = {
  getItem: (name) => SecureStore.getItemAsync(name),
  setItem: (name, value) => SecureStore.setItemAsync(name, value),
  removeItem: (name) => SecureStore.deleteItemAsync(name),
}

interface Stored extends SignedIn {
  /** This install's own id: the server lists each device once, and ends its streams by it. */
  deviceId: string
}

interface SessionState extends Stored {
  session: Session | null
  /** Whether the keychain has been read: until then, nobody is known to be signed in or out. */
  ready: boolean
  /** Ended by the server (a 401): the sign-in says so. */
  endedBy: 'server' | null
}

export const useSession = create<SessionState>()(
  persist((): SessionState => ({ server: null, profiles: [], current: null, deviceId: randomUUID(), session: null, ready: false, endedBy: null }), {
    name: 'zontv.session',
    version: 1,
    storage: createJSONStorage(() => keychain),
    partialize: ({ server, profiles, current, deviceId }): Stored => ({ server, profiles, current, deviceId }),
    merge: (stored, current): SessionState => {
      const merged = { ...current, ...(stored as Stored) }
      return { ...merged, session: sessionOf(merged) }
    },
    onRehydrateStorage: () => () => useSession.setState({ ready: true }),
  }),
)

function update(change: Partial<SignedIn & Pick<SessionState, 'endedBy'>>) {
  useSession.setState((state) => ({ ...change, session: sessionOf({ ...state, ...change }) }))
}

let requests: Api['axiosInstance'] | undefined

/** The API for a server, with a deadline on every request: made from the SDK's own axios, which has none. */
export function createApi(serverUrl: string, accessToken?: string): Api {
  const client = new Jellyfin({
    clientInfo: { name: 'ZonTV', version: Constants.expoConfig?.version ?? '0.0.0' },
    deviceInfo: { name: 'Apple TV', id: useSession.getState().deviceId },
  })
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

/** Why a sign-in failed, as core sorts it, and how many wrong passwords are left before the lockout. */
export class SignInError extends Error {
  readonly reason: SignInProblem
  readonly triesLeft?: number
  constructor(reason: SignInProblem, triesLeft?: number) {
    super(reason)
    this.reason = reason
    this.triesLeft = triesLeft
  }
}

const WRONG_PASSWORDS_KEY = 'zontv.wrongPasswords'

/** Counts a password, right or wrong, toward the server's lockout (core's rule). */
async function countPassword(server: string, username: string, wrong: boolean): Promise<WrongPasswords> {
  const kept = await AsyncStorage.getItem(WRONG_PASSWORDS_KEY).catch(() => null)
  let record: WrongPasswords | undefined
  try {
    record = kept ? (JSON.parse(kept) as WrongPasswords) : undefined
  } catch {
    // Unreadable: counted from none.
  }
  record = wrongPasswordCount(record, server, username, wrong)
  await AsyncStorage.setItem(WRONG_PASSWORDS_KEY, JSON.stringify(record)).catch(() => undefined)
  return record
}

/** Keeps a sign-in the server gave (a password's, or Quick Connect's) and takes it as the current profile. */
export function adopt(remote: string, { AccessToken, User }: AuthenticationResult): void {
  if (!AccessToken || !User?.Id) throw new SignInError('wrongPassword')
  const profile: Profile = { userId: User.Id, userName: User.Name ?? '', accessToken: AccessToken }
  // Whoever just signed in has said who they are.
  usePicked.setState({ picked: true, ask: false })
  update({ ...withSignIn(useSession.getState(), remote, profile), endedBy: null })
}

export async function signIn(remote: string, username: string, password: string): Promise<void> {
  try {
    const { data } = await createApi(remote).authenticateUserByName(username, password)
    void countPassword(remote, username, false)
    adopt(remote, data)
  } catch (error) {
    if (error instanceof SignInError) throw error
    const problem = signInProblem(error)
    // Only the server's own "wrong password" counts toward its lockout.
    if (problem !== 'wrongPassword') throw new SignInError(problem)
    throw new SignInError(problem, triesLeft(await countPassword(remote, username, true), remote, username))
  }
}

/** Another of the profiles signed in here. */
export const switchTo = (userId: string): void => update({ current: userId, endedBy: null })

export function setProfileLanguage(userId: string, language: string | undefined): void {
  update({ profiles: withLanguage(useSession.getState().profiles, userId, isProfileLanguage(language) ? language : undefined) })
}

/**
 * The current profile signs out, on the server too unless the server ended it already (`ended`).
 * With others signed in here it's asked who's watching, so the next one's PIN is asked for.
 */
export async function signOut({ ended = false }: { ended?: boolean } = {}): Promise<void> {
  const state = useSession.getState()
  const api = state.session && !ended ? getApi() : undefined
  const { profiles, current } = withoutCurrent(state)
  usePicked.setState({ picked: false, ask: !!current })
  update({ profiles, current, endedBy: ended ? 'server' : null })
  await api?.logout().catch(() => {})
}

/** Runs when one profile gives way to another or to nobody: one's progress is never shown to the next. */
export const onProfileChange = (listener: () => void): (() => void) =>
  useSession.subscribe((state, before) => {
    if (state.current !== before.current && before.current !== null) listener()
  })
