import NetInfo from '@react-native-community/netinfo'
import { focusManager, MutationCache, onlineManager, QueryCache, QueryClient } from '@tanstack/react-query'
import { problemOf, QUERY_DEFAULTS, refreshWatchState as refreshIn } from '@zontv/core'
import { AppState } from 'react-native'
import { create } from 'zustand'
import { onProfileChange, signOut, useSession } from './session'

/** The one query cache, with the phone app's rules: a 401 signs out, an unanswered request is said. */

/** `offline`: no network at all; `unreachable`: a network, and a server that doesn't answer. */
export const useConnection = create<{ offline: boolean; unreachable: boolean }>(() => ({ offline: false, unreachable: false }))

function noteFailure(error: unknown, owner?: unknown) {
  const problem = problemOf(error)
  const session = useSession.getState().session
  // Only the profile it was for: a 401 that settles after a switch isn't the next one's.
  if (problem === 'signedOut' && session && (owner === undefined || owner === session.userId)) void signOut({ ended: true })
  else if (problem === 'unreachable' && onlineManager.isOnline()) useConnection.setState({ unreachable: true })
}

export const queryClient = new QueryClient({
  queryCache: new QueryCache({
    onError: (error, query) => noteFailure(error, query.meta?.owner),
    onSuccess: () => useConnection.getState().unreachable && useConnection.setState({ unreachable: false }),
  }),
  mutationCache: new MutationCache({ onError: (error) => noteFailure(error) }),
  defaultOptions: { queries: { ...QUERY_DEFAULTS } },
})

onProfileChange(() => {
  queryClient.clear()
  useConnection.setState({ unreachable: false })
})

onlineManager.setEventListener((setOnline) =>
  NetInfo.addEventListener(({ isConnected }) => {
    useConnection.setState({ offline: isConnected === false })
    setOnline(isConnected !== false)
  }),
)

// Back from the TV's home screen: what's stale is asked again.
focusManager.setEventListener((setFocused) => {
  const subscription = AppState.addEventListener('change', (status) => setFocused(status === 'active'))
  return () => subscription.remove()
})

/** After playback: what shows progress is asked again (core's list). */
export const refreshWatchState = () => refreshIn(queryClient)
