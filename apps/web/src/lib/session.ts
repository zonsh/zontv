import { Jellyfin, type Api } from '@jellyfin/sdk'
import { normalizeServerUrl, REQUEST_TIMEOUT_MS, signInProblem, signInWords, triesLeft, type Viewer, wrongPasswordCount, type WrongPasswords } from '@zontv/core'
import axios from 'axios'
import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { Messages } from '../i18n'
import { accountsOffered, closeProfile, isOwnKey, isOwnServer, moveIn, openOnDevice, type OpenRefusal, isRefusal, type OwnSignIn, ownHeaders, removeFromDevice } from './accounts'
import { resetConnection } from './connection'
import { forget, stored, store, storedJson, storeJson, tab } from './deviceStorage'
import { statusOf } from './errors'
import { queryClient } from './queryClient'

const DEVICE_ID_KEY = 'zontv.deviceId'
/** Where the profiles signed in on this device are kept, shared by every tab. */
const SESSION_KEY = 'zontv.session'
/** The profile open in this tab, on ZonTV's accounts with several profiles: gone with the tab, so the next visit asks who's watching. */
const OPENED_KEY = 'zontv.opened'

// crypto.randomUUID only exists in secure contexts (https or localhost); the app is also
// opened over plain http on the LAN/Tailscale, so build the id from getRandomValues instead.
function randomId(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('')
}

function deviceId(): string {
  let id = stored(DEVICE_ID_KEY)
  if (!id) {
    // Without storage, a new id each visit.
    id = randomId()
    store(DEVICE_ID_KEY, id)
  }
  return id
}

export const jellyfin = new Jellyfin({
  // The server's devices and activity pages tell which build someone runs.
  clientInfo: { name: 'ZonTV', version: `${__ZONTV_VERSION__}+${__ZONTV_COMMIT__}` },
  deviceInfo: { name: 'ZonTV Web', id: deviceId() },
})

export interface Session {
  serverUrl: string
  /** The key every request carries. Empty for a profile on ZonTV's accounts that isn't the open one: the device's key opens it. */
  accessToken: string
  userId: string
  userName: string
}

interface SessionState {
  /** The profile watching now; none while "Who's watching?" asks. */
  session: Session | null
  /** Every profile signed in on this device: switching between them needs no password. */
  profiles: Session[]
  /** This device's key on ZonTV's accounts (accounts.ts), where the server has them on. */
  device?: string
  signIn: (serverUrl: string, username: string, password: string) => Promise<void>
  /** Store a session from an auth result obtained elsewhere (e.g. Quick Connect). */
  adopt: (serverUrl: string, auth: OwnSignIn) => void
  /** Watch as another profile signed in on this device. */
  switchTo: (userId: string) => void
  /**
   * The same on ZonTV's accounts, where the server opens it: why it didn't, or what to do once it
   * may (`enter`). Throws where the server gave no answer.
   */
  open: (userId: string, pin?: string) => Promise<OpenRefusal | { enter: () => void }>
  /** Signs the current profile out, here and on the server; the others stay. */
  signOut: () => Promise<void>
  /** Takes a profile off this device, whichever it is, without its password; its sign-in ends too. */
  remove: (userId: string) => void
}

let cachedApi: Api | null = null

/** Every request of a session, with a deadline (core's REQUEST_TIMEOUT_MS): the SDK's own axios has none. */
const requests = axios.create({ timeout: REQUEST_TIMEOUT_MS })

/** A client for any server and sign-in, with the same deadline as the session's own. */
export function clientFor(serverUrl: string, token?: string): Api {
  return jellyfin.createApi(serverUrl, token, requests)
}

/**
 * A client to sign in with: on ZonTV's accounts where this server has them on (the answer then
 * holds ZonTV's keys), else Jellyfin's as ever.
 */
export async function signInClient(serverUrl: string): Promise<Api> {
  if (!(await accountsOffered(serverUrl))) return clientFor(serverUrl)
  return jellyfin.createApi(serverUrl, undefined, axios.create({ timeout: REQUEST_TIMEOUT_MS, headers: ownHeaders(useSession.getState().device) }))
}

/** Who asks ZonTV's accounts: this app, with the key given (the open profile's), and the device's. */
export const asker = (key?: string) => ({ header: clientFor(DEFAULT_SERVER, key).authorizationHeader, device: useSession.getState().device })

/** A profile on ZonTV's accounts: opened by the server, with the device's key. */
export const onAccounts = (profile: Session | null | undefined) => !!profile && isOwnServer(profile.serverUrl) && (!profile.accessToken || isOwnKey(profile.accessToken))

/** As it is kept among the device's profiles: on ZonTV's accounts without its key. */
const listed = (profile: Session): Session => (onAccounts(profile) ? { ...profile, accessToken: '' } : profile)

// Shared with the app (core), and named here for the pages that already take it from the session.
export { normalizeServerUrl }

/** Wrong passwords typed on this browser, counted toward the server's lockout (core's rule, as on the phone). */
const WRONG_PASSWORDS_KEY = 'zontv.wrongPasswords'

function countWrongPassword(serverUrl: string, username: string, wrong: boolean) {
  storeJson(WRONG_PASSWORDS_KEY, wrongPasswordCount(storedJson<WrongPasswords>(WRONG_PASSWORDS_KEY), serverUrl, username, wrong))
}

/** A new profile: nothing cached for the last one may show. */
function forgetCache() {
  cachedApi = null
  queryClient.clear()
  resetConnection()
}

export const useSession = create<SessionState>()(
  persist(
    (set, get) => ({
      session: null,
      profiles: [],
      async signIn(serverUrl, username, password) {
        const base = normalizeServerUrl(serverUrl)
        try {
          const { data } = await (await signInClient(base)).authenticateUserByName(username, password)
          countWrongPassword(base, username, false)
          get().adopt(base, data)
        } catch (err) {
          if (statusOf(err) === 401) countWrongPassword(base, username, true)
          throw err
        }
      },
      adopt(serverUrl, auth) {
        if (!auth.AccessToken || !auth.User?.Id) throw new Error('Server did not return a session')
        const session = {
          serverUrl: normalizeServerUrl(serverUrl),
          accessToken: auth.AccessToken,
          userId: auth.User.Id,
          userName: auth.User.Name ?? '',
        }
        const { session: before, profiles } = get()
        // Another profile was open in this tab: its key isn't needed any more.
        if (before && before.userId !== session.userId) putDown(before)
        forgetCache()
        // Opened again and again on ZonTV's accounts, a profile keeps its place.
        const known = onAccounts(session) && profiles.some((p) => p.userId === session.userId)
        set({
          session,
          profiles: known ? profiles.map((p) => (p.userId === session.userId ? listed(session) : p)) : [...profiles.filter((p) => p.userId !== session.userId), listed(session)],
          ...(auth.DeviceKey && { device: auth.DeviceKey }),
        })
      },
      switchTo(userId) {
        const profile = get().profiles.find((p) => p.userId === userId)
        if (!profile || profile.userId === get().session?.userId) return set({ session: profile ?? get().session })
        forgetCache()
        set({ session: profile })
      },
      async open(userId, pin) {
        const answer = await openOnDevice(asker(), userId, pin)
        return isRefusal(answer) ? answer : { enter: () => get().adopt(DEFAULT_SERVER, answer) }
      },
      remove(userId) {
        const { session, profiles } = get()
        const profile = profiles.find((p) => p.userId === userId)
        if (profile && onAccounts(profile)) removeFromDevice(asker(), userId).catch(() => {})
        else if (profile) clientFor(profile.serverUrl, profile.accessToken).logout().catch(() => {})
        if (session?.userId === userId) forgetCache()
        set({ session: session?.userId === userId ? null : session, profiles: profiles.filter((p) => p.userId !== userId) })
      },
      async signOut() {
        const { session, profiles } = get()
        if (session) await getApi().logout().catch(() => {})
        forgetCache()
        set({ session: null, profiles: profiles.filter((p) => p.userId !== session?.userId) })
      },
    }),
    {
      name: SESSION_KEY,
      // 2: a profile may be on ZonTV's accounts (no key among `profiles`). A page still open from
      // before then leaves it alone (followOtherTabs).
      version: 2,
      partialize: (s) => ({
        session: keepsOpen(s) ? s.session : null,
        profiles: s.profiles,
        ...(s.device && { device: s.device }),
      }),
      merge: (persisted, current) => {
        const state = { ...current, ...(persisted as Partial<SessionState> | undefined) }
        const opened = storedJson<Session>(OPENED_KEY, tab)
        if (opened && onAccounts(opened) && state.profiles.some((p) => p.userId === opened.userId && onAccounts(p))) return { ...state, session: opened }
        return keepsOpen(state) ? state : { ...state, session: null }
      },
      // Before profiles, only the one session was kept: it becomes the first profile.
      migrate: (persisted, version) => {
        const state = persisted as { session: Session | null; profiles?: Session[] }
        return version < 1 ? { ...state, profiles: state.session ? [state.session] : [] } : state
      },
    },
  ),
)

/**
 * Whether the open profile outlives the tab. One of several on ZonTV's accounts doesn't: the next
 * visit asks who's watching, and with the key left in this browser a parent's profile would open
 * without its PIN.
 */
function keepsOpen({ session, profiles }: Pick<SessionState, 'session' | 'profiles'>): boolean {
  return !onAccounts(session) || profiles.length < 2
}

/** This tab's own copy of it, for a reload. */
useSession.subscribe(({ session }) => {
  if (session && onAccounts(session)) storeJson(OPENED_KEY, session, tab)
  else forget(OPENED_KEY, tab)
})

/** Ends the key of a profile no longer open here; the profile stays signed in on the device. */
function putDown(before: Session) {
  if (isOwnKey(before.accessToken)) closeProfile(asker(before.accessToken)).catch(() => {})
}

let moving: Promise<void> | undefined

/**
 * Profiles signed in on this device before the server had accounts of its own, moved over to them:
 * each one's Jellyfin key for ZonTV's, behind the page, with nobody asked to sign in again. What
 * can't be moved now stays as it is, and is tried again with the next visit.
 *
 * `opened`: whether this visit has said who's watching. If not, no profile is opened: the page
 * asks, and the server checks the PIN.
 */
export function moveToAccounts(opened: boolean): Promise<void> {
  moving ??= move(opened).finally(() => (moving = undefined))
  return moving
}

async function move(opened: boolean) {
  const old = (p: Session) => isOwnServer(p.serverUrl) && !!p.accessToken && !isOwnKey(p.accessToken)
  const { profiles, session } = useSession.getState()
  const waiting = profiles.filter(old)
  if (session && old(session) && !waiting.some((p) => p.userId === session.userId)) waiting.unshift(session)
  if (!waiting.length || !(await accountsOffered(DEFAULT_SERVER))) return
  // All of them first, then kept at once: what is on screen never sees half of them moved. Closed
  // in between, the next visit moves them again, onto the same device.
  let { device } = useSession.getState()
  const moved = new Map<string, OwnSignIn | undefined>()
  for (const profile of waiting) {
    const open = (opened || profiles.length < 2) && session?.userId === profile.userId
    try {
      const answer = await moveIn({ ...asker(profile.accessToken), device }, open)
      device = answer.DeviceKey ?? device
      moved.set(profile.accessToken, answer)
    } catch (error) {
      // Jellyfin no longer takes it: the key goes, and the profile asks for its password.
      if (statusOf(error) === 401) moved.set(profile.accessToken, undefined)
    }
  }
  useSession.setState((now) => {
    const own = now.session && moved.has(now.session.accessToken) ? moved.get(now.session.accessToken)?.AccessToken : now.session?.accessToken
    return {
      device,
      profiles: now.profiles.map((p) => (moved.has(p.accessToken) ? { ...p, accessToken: '' } : p)),
      session: now.session && own ? { ...now.session, accessToken: own } : null,
    }
  })
  cachedApi = null
}

/**
 * Every tab keeps the same profiles: the store writes its whole state on each change, so a tab
 * with an old list would otherwise drop a profile signed in from another tab (its sign-in lost
 * here, still valid on the server) or bring back one removed there. Each tab keeps watching its
 * own profile, unless another tab took it off this device.
 */
function followOtherTabs(event: StorageEvent) {
  if (event.key !== SESSION_KEY || !event.newValue) return
  let stored: { state?: { profiles?: Session[]; device?: string }; version?: number }
  try {
    stored = JSON.parse(event.newValue) as typeof stored
  } catch {
    return
  }
  const profiles = stored.state?.profiles
  if (stored.version !== 2 || !Array.isArray(profiles)) return
  const device = stored.state?.device
  const { session, profiles: mine } = useSession.getState()
  // The same profile again (signed in anew there): its newer sign-in.
  const found = session ? (profiles.find((p) => p.userId === session.userId) ?? null) : null
  // On ZonTV's accounts each tab has a key of its own, and keeps it.
  const kept = found && session && onAccounts(found) ? session : found
  // Only a real change is written back: the other tab hears this write too, and an unchanged one
  // would echo between them forever (each tab's own profile differs).
  if (JSON.stringify(profiles) === JSON.stringify(mine) && JSON.stringify(kept) === JSON.stringify(session) && device === useSession.getState().device) return
  if (session && !kept) forgetCache()
  else if (kept && kept.accessToken !== session?.accessToken) {
    // Signed in anew there, perhaps after this tab was told its sign-in had ended: this tab is
    // signed in again too, and stops asking for a password it no longer needs. What it has cached
    // is still this profile's, so it stays.
    cachedApi = null
    resetConnection()
  }
  useSession.setState({ session: kept, profiles, device })
  // Moved over in the other tab, while this one still goes by the key from before.
  if (kept && onAccounts(found) && !onAccounts(kept)) void moveToAccounts(true)
}
if (typeof window !== 'undefined') window.addEventListener('storage', followOtherTabs)

/** The authenticated API client for the current session. Only call this behind the auth guard. */
export function getApi(): Api {
  const { session } = useSession.getState()
  if (!session) throw new Error('Not signed in')
  if (!cachedApi || cachedApi.basePath !== session.serverUrl || cachedApi.accessToken !== session.accessToken) {
    cachedApi = clientFor(session.serverUrl, session.accessToken)
  }
  return cachedApi
}

/** The server as people know it: its host name, without the scheme or path. */
export function serverName(): string | undefined {
  const url = useSession.getState().session?.serverUrl
  if (!url) return undefined
  try {
    return new URL(url).host
  } catch {
    return url
  }
}

export function userId(): string {
  const { session } = useSession.getState()
  if (!session) throw new Error('Not signed in')
  return session.userId
}

/** Who asks, as core's functions that talk to the server take it. */
export const viewer = (): Viewer => ({ api: getApi(), userId: userId() })

/** The server sign-in starts with: the build's own, else the one this page is served beside. */
export const DEFAULT_SERVER: string = import.meta.env.VITE_JELLYFIN_URL ?? `${location.origin}/jellyfin`

/**
 * What a failed sign-in says, and under which field, for the three sign-in forms (Login, a
 * profile's password, signing in again): core's signInWords, as on the phone, with the tries left
 * this browser counted. `wrongPassword` is the form's own words for it (Login asks about the name too).
 * `counted: false` leaves the tries out: an admin account is never locked, so a countdown to it
 * would only alarm.
 */
export function signInMessage(
  error: unknown,
  t: Messages,
  { server, username, wrongPassword, counted = true }: { server: string; username: string; wrongPassword: string; counted?: boolean },
): { field: 'password' | 'server'; message: string } {
  // Only ZonTV's own accounts say so: too many wrong passwords, from here or for this name.
  if (statusOf(error) === 429) return { field: 'password', message: t.login.tooMany }
  return signInWords(signInProblem(error), { signIn: t.login, errors: t.errors }, {
    wrongPassword,
    unreachable: t.login.serverUnreachable(server),
    triesLeft: counted ? triesLeft(storedJson<WrongPasswords>(WRONG_PASSWORDS_KEY), server, username) : undefined,
  })
}
