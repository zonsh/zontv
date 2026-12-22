import { dehydrate, hydrate, type DehydratedState } from '@tanstack/react-query'
import { nameOf, type KeyName } from '@zontv/core'
import { queryClient } from './queryClient'
import { forget, storedJson, storeJson } from './deviceStorage'
import { useSession } from './session'

/**
 * The home page's rows, kept on the device between visits: opened again (a home-screen app iOS
 * closed meanwhile, say), it shows them at once, and asks the server again behind them, instead of
 * a page of placeholders through several round trips.
 */
const KEY = 'zontv.homeCache'
// With them, a dubbed show's episode count (dubs.ts): costly to ask, and it rarely changes.
const KEPT = new Set<KeyName>(['continue', 'favorites', 'latest', 'views', 'featured', 'genres', 'genreRow', 'heroImage', 'germanDubEpisodes'])
/** Older than this, it's not worth showing even for a moment. */
const MAX_AGE_MS = 12 * 60 * 60_000
const SAVE_AFTER_MS = 2_000
/** This build's own address: a new release starts afresh, as the data's shape may have changed. */
const BUILD = import.meta.url

interface Saved {
  build: string
  user: string
  savedAt: number
  state: DehydratedState
}

const currentUser = () => useSession.getState().session?.userId

/** Before the first paint: what the same profile saw last time on this device. */
export function restoreHomeCache() {
  const saved = storedJson<Saved>(KEY)
  if (!saved) return
  if (saved.build !== BUILD || saved.user !== currentUser() || Date.now() - saved.savedAt > MAX_AGE_MS) {
    forget(KEY)
    return
  }
  try {
    hydrate(queryClient, saved.state)
  } catch {
    // The saved state unreadable: the page simply loads as usual.
  }
}

/** From now on, the rows are saved a moment after they change; another profile drops them. */
export function keepHomeCache() {
  let timer: ReturnType<typeof setTimeout> | undefined
  const save = () => {
    const user = currentUser()
    if (!user) return
    const state = dehydrate(queryClient, {
      shouldDehydrateQuery: (query) => query.state.status === 'success' && KEPT.has(nameOf(query)),
    })
    // Full or blocked: the next visit loads as usual.
    storeJson(KEY, { build: BUILD, user, savedAt: Date.now(), state } satisfies Saved)
  }
  queryClient.getQueryCache().subscribe((event) => {
    if (event.type !== 'updated' || !KEPT.has(nameOf(event.query))) return
    clearTimeout(timer)
    timer = setTimeout(save, SAVE_AFTER_MS)
  })
  useSession.subscribe((state, before) => {
    if (state.session?.userId === before.session?.userId) return
    clearTimeout(timer)
    forget(KEY)
  })
}
