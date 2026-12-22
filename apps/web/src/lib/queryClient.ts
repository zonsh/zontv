import { MutationCache, onlineManager, QueryCache, QueryClient } from '@tanstack/react-query'
import { noteFailure, noteSuccess } from './connection'
import { isTv } from '../tv/detect'
import { askNow as askNowIn, QUERY_DEFAULTS, type AskedQuery } from '@zontv/core'

/** The app's one query cache, shared with the session so a profile switch can empty it. */
export const queryClient = new QueryClient({
  // Every request tells how the server stands: signed out, or out of reach.
  queryCache: new QueryCache({ onError: noteFailure, onSuccess: noteSuccess }),
  mutationCache: new MutationCache({ onError: (error) => noteFailure(error) }),
  defaultOptions: {
    // A minute current; once more for a hiccup, never for an answer that won't change (core's, as in the app).
    // On a TV what a page showed is kept through a film: Back lands on it as it was left.
    queries: { ...QUERY_DEFAULTS, refetchOnWindowFocus: false, ...(isTv && { gcTime: 4 * 60 * 60_000 }) },
  },
})

/**
 * Asks the server now, for the start of a play: core's askNow (shared with the app), with the
 * browser's online state. Offline, the cached answer, or a failure at once where there's none.
 */
export function askNow<T>(client: QueryClient, options: AskedQuery<T>): Promise<T> {
  return askNowIn(client, options, onlineManager.isOnline())
}
