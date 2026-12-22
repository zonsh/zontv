import AsyncStorage from '@react-native-async-storage/async-storage'
import NetInfo from '@react-native-community/netinfo'
import { createAsyncStoragePersister } from '@tanstack/query-async-storage-persister'
import { focusManager, MutationCache, onlineManager, QueryCache, QueryClient, type Query } from '@tanstack/react-query'
import { nameOf, problemOf, QUERY_DEFAULTS, refreshWatchState as refreshIn, type KeyName } from '@zontv/core'
import { AppState, Platform } from 'react-native'
import { create } from 'zustand'
import { KEPT_FOR_MS } from './library'
import { onProfileChange, signOut, useSession } from './session'

/**
 * The app's one query cache and what it does when a request fails: the same rules as the web's
 * (core's problemOf and shouldRetry), with a phone's own signals for being online and in front.
 */

interface Connection {
  /** The last requests got no answer though the device is online: the server, or the way to it, is down. */
  unreachable: boolean
}

export const useConnection = create<Connection>(() => ({ unreachable: false }))

/** Whether the device has a network at all, as the system says. */
export const useOnline = create<{ online: boolean }>(() => ({ online: true }))

/**
 * `owner`: the profile the request was for, where known. Each query says it in its meta
 * (`meta: { owner: user }`), not by where the user sits in its key, so a 401 that settles after
 * a sign-out or a switch belongs to the profile that's gone, and mustn't sign out the one that
 * took over. A query that doesn't say is taken as the current profile's.
 */
function noteFailure(error: unknown, owner?: unknown) {
  const problem = problemOf(error)
  const session = useSession.getState().session
  // The server no longer takes this sign-in (password changed, signed out elsewhere): to the
  // sign-in, which says so; the cache empties with the profile.
  if (problem === 'signedOut' && session && (owner === undefined || owner === session.userId)) void signOut({ ended: true })
  else if (problem === 'unreachable' && onlineManager.isOnline()) useConnection.setState({ unreachable: true })
}

function noteSuccess() {
  if (useConnection.getState().unreachable) useConnection.setState({ unreachable: false })
}

export const queryClient = new QueryClient({
  queryCache: new QueryCache({ onError: (error, query) => noteFailure(error, query.meta?.owner), onSuccess: noteSuccess }),
  mutationCache: new MutationCache({ onError: (error) => noteFailure(error) }),
  defaultOptions: {
    queries: {
      // A minute current; once more for a hiccup, never for an answer that won't change (core's, as on the web).
      ...QUERY_DEFAULTS,
    },
  },
})

// One profile's cache is never another's: a sign-out or switch empties it, the saved copy too.
onProfileChange(() => {
  queryClient.clear()
  void persister.removeClient()
  useConnection.setState({ unreachable: false })
})

// Online and offline as the system says: queries wait while offline and catch up after.
onlineManager.setEventListener((setOnline) =>
  NetInfo.addEventListener((state) => {
    const online = state.isConnected !== false
    useOnline.setState({ online })
    setOnline(online)
  }),
)

// Back in front: what's stale is asked again (watched on the TV meanwhile, say).
focusManager.setEventListener((setFocused) => {
  const subscription = AppState.addEventListener('change', (status) => {
    if (Platform.OS !== 'web') setFocused(status === 'active')
  })
  return () => subscription.remove()
})

/** After playback: what shows progress is asked again, the costly lists when next opened (core's list, as on the web). */
export const refreshWatchState = () => refreshIn(queryClient)

/** Home's rows, saved on the device so a cold start shows them at once, then catches up. */
const KEPT = new Set<KeyName>(['continue', 'favorites', 'views', 'latest'])

const persister = createAsyncStoragePersister({ storage: AsyncStorage, key: 'zontv.queries', throttleTime: 2_000 })

export const persistOptions = {
  persister,
  // As long as Home's rows stay in memory (library's KEPT_FOR_MS): a restored copy is never older.
  maxAge: KEPT_FOR_MS,
  // A new build may shape its data differently: it starts afresh.
  buster: '2',
  dehydrateOptions: {
    shouldDehydrateQuery: (query: Query) => query.state.status === 'success' && KEPT.has(nameOf(query)),
  },
}
