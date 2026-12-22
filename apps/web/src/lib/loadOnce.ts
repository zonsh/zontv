/** How long code that didn't come is waited for before it's asked again, once. */
const RETRY_MS = 1_000

/**
 * A piece of the app's code (a page, a card's panel, a dialog), asked for once and shared by
 * whoever needs it; a failed ask (a phone just awake, the tunnel reconnecting) is asked again once,
 * and if that fails too it isn't kept, so a later ask starts over. Whether asking again fetches
 * anew is up to the browser (some keep a failed import for the tab, see errors.ts); where it does,
 * this saves a reload, and where it doesn't, it costs a second, and the words say to reload.
 */
export function loadOnce<T>(load: () => Promise<T>): () => Promise<T> {
  let loading: Promise<T> | undefined
  return () =>
    (loading ??= load()
      .catch(() => new Promise((wait) => setTimeout(wait, RETRY_MS)).then(load))
      .catch((error: unknown) => {
        loading = undefined
        throw error
      }))
}
