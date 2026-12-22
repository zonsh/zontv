import type { Query } from '@tanstack/react-query'
import { create } from 'zustand'
import { problemOf } from './errors'

interface Connection {
  /** The server no longer takes this profile's sign-in (signed out elsewhere, password changed). */
  signedOut: boolean
  /** The last requests got no answer: the server, or the way to it, is down. */
  unreachable: boolean
}

/** How the server stands, as the app's requests last found it. */
export const useConnection = create<Connection>(() => ({ signedOut: false, unreachable: false }))

/** Requests made with another profile's sign-in (checking the profiles on this device) say nothing about this one's. */
const ownRequest = (query?: Query<unknown, unknown, unknown, readonly unknown[]>) => !query?.meta?.otherProfile

export function noteFailure(error: unknown, query?: Query<unknown, unknown, unknown, readonly unknown[]>) {
  if (!ownRequest(query)) return
  const problem = problemOf(error)
  if (problem === 'signedOut') useConnection.setState({ signedOut: true })
  else if (problem === 'unreachable') useConnection.setState({ unreachable: true })
}

export function noteSuccess(_data: unknown, query?: Query<unknown, unknown, unknown, readonly unknown[]>) {
  if (ownRequest(query) && useConnection.getState().unreachable) useConnection.setState({ unreachable: false })
}

/** Another profile, or this one signed in afresh: nothing found before holds. */
export function resetConnection() {
  useConnection.setState({ signedOut: false, unreachable: false })
}
