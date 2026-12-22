import type { ProfileLanguage } from './profilePrefs'

/**
 * Who is signed in on a device that keeps several people (a family's tablet, the TV), as plain
 * data: each app keeps it its own way (the keychain) and these say what a sign-in, a sign-out or a
 * switch makes of it.
 */

/** A person signed in on this device. */
export interface Profile {
  userId: string
  userName: string
  accessToken: string
  /** The interface language chosen in ZonTV's settings, on any device. */
  language?: ProfileLanguage
}

/** Where the server is. */
export interface ServerUrls {
  remote: string
}

export interface SignedIn {
  server: ServerUrls | null
  /** Everyone signed in here, in the order they first signed in. */
  profiles: Profile[]
  /** Whose turn it is, by user id. */
  current: string | null
}

/** The profile in use, with where its server is: what every request needs. */
export interface Session extends Profile {
  serverUrl: string
}

/** The session these make, if someone is signed in. */
export function sessionOf({ server, profiles, current }: SignedIn): Session | null {
  const profile = profiles.find((p) => p.userId === current)
  return server && profile ? { ...profile, serverUrl: server.remote } : null
}

/** Someone signed in: theirs is the turn. On another server, the last one's profiles go. */
export function withSignIn(state: SignedIn, remote: string, profile: Profile): SignedIn {
  const same = state.server?.remote === remote
  const others = same ? state.profiles.filter((p) => p.userId !== profile.userId) : []
  return { server: same && state.server ? state.server : { remote }, profiles: [...others, profile], current: profile.userId }
}

/** The current profile signed out: the next one signed in here takes over, if there is one. */
export function withoutCurrent(state: SignedIn): SignedIn {
  const profiles = state.profiles.filter((p) => p.userId !== state.current)
  return { ...state, profiles, current: profiles[0]?.userId ?? null }
}

/** One profile's language, as its settings on the server say. */
export const withLanguage = (profiles: Profile[], userId: string, language: ProfileLanguage | undefined): Profile[] =>
  profiles.map((p) => (p.userId === userId ? { ...p, language } : p))
