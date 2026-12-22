import type { SignInProblem } from './errors'
import { normalizeServerUrl } from './server'
import type { ErrorWords, SignInWords } from './words'

/**
 * The server locks an account after this many wrong passwords in a row (the usual accounts'
 * LoginAttemptsBeforeLockout); it tells no one signing in how many are left, so each client
 * counts them itself.
 */
export const LOCKOUT_AFTER = 5

/**
 * Wrong passwords typed on a device since each account last signed in there with one, by
 * account. Each client keeps it its own way (the web in localStorage, the app in AsyncStorage),
 * as cachedBitrate's measure; these functions only read and change it.
 */
export type WrongPasswords = Record<string, number>

// Names sign in whatever their case, and a server whatever way its address was typed.
const account = (server: string, username: string) => `${normalizeServerUrl(server)} ${username.trim().toLowerCase()}`

const countOf = (record: WrongPasswords | undefined, key: string) => {
  const n = record?.[key]
  return typeof n === 'number' && n > 0 ? n : 0
}

/** The record after a sign-in: one more for a wrong password, back to none for a right one. */
export function wrongPasswordCount(record: WrongPasswords | undefined, server: string, username: string, wrong: boolean): WrongPasswords {
  const key = account(server, username)
  const next = { ...record }
  if (wrong) next[key] = countOf(record, key) + 1
  else delete next[key]
  return next
}

/**
 * How many more wrong passwords the account takes before the server locks it, as far as this
 * device knows: wrong passwords typed on another device meanwhile aren't in it.
 */
export function triesLeft(record: WrongPasswords | undefined, server: string, username: string): number {
  return LOCKOUT_AFTER - countOf(record, account(server, username))
}

/** A sign-in form's own words for what core can't say for it. */
export interface SignInForm {
  /** A wrong password, the form's way (a form that asks for the name asks about it too). */
  wrongPassword: string
  /** No server at the address, the form's way (one that shows the address may point to it). */
  unreachable: string
  /** What triesLeft gives, said after a wrong password; left out, it isn't said. */
  triesLeft?: number
}

/**
 * What a failed sign-in says, and under which field, on every sign-in form of both clients: a
 * wrong password says how many tries are left before the lockout; a server failure (5xx) is the
 * server's fault, not its address.
 */
export function signInWords(problem: SignInProblem, t: SignInWords & ErrorWords, form: SignInForm): { field: 'password' | 'server'; message: string } {
  switch (problem) {
    case 'wrongPassword':
      return { field: 'password', message: form.triesLeft === undefined ? form.wrongPassword : `${form.wrongPassword} ${t.signIn.triesLeft(form.triesLeft)}` }
    case 'refused':
      return { field: 'password', message: t.signIn.refused }
    case 'serverError':
      return { field: 'server', message: t.errors.other }
    case 'unreachable':
      return { field: 'server', message: form.unreachable }
  }
}
