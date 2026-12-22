import type { ErrorWords, SharedWords } from './words'

/**
 * What a failed request means for the person in front of it. `offline`: the device has no
 * network, so nothing was asked at all (askNow with nothing cached).
 */
export type Problem = 'signedOut' | 'unreachable' | 'notFound' | 'forbidden' | 'offline' | 'other'

/**
 * A request not even sent, as the device is offline: askNow's failure with nothing cached. Told
 * apart from the server's own failures, which would blame a server nobody asked.
 */
export class OfflineError extends Error {
  constructor() {
    super('offline')
    this.name = 'OfflineError'
  }
}

/** The HTTP status of a failed request, where the server answered at all. */
export function statusOf(error: unknown): number | undefined {
  return (error as { response?: { status?: number } } | null)?.response?.status
}

/**
 * How long a request waits for the server's answer. Without a deadline one sent down a half-open
 * tunnel, or to a server stuck on its own disk, waits for ever and the screen with it; past it,
 * it counts as unanswered (problemOf: unreachable) and is asked again like any other.
 */
export const REQUEST_TIMEOUT_MS = 30_000

/** A request that got no answer: the network, the tunnel, or the server itself is down. */
function unanswered(error: unknown): boolean {
  const e = error as { isAxiosError?: boolean; response?: unknown; name?: string; message?: string } | null
  if (e?.isAxiosError) return !e.response
  // fetch's own words: Chromium, Safari, and React Native.
  return e?.name === 'TypeError' && /fetch|network|load failed/i.test(e.message ?? '')
}

export function problemOf(error: unknown): Problem {
  if (error instanceof OfflineError) return 'offline'
  const status = statusOf(error)
  if (status === 401) return 'signedOut'
  if (status === 403) return 'forbidden'
  if (status === 404) return 'notFound'
  // The proxy in front of the server answers for it when it's gone.
  if (status === 502 || status === 503 || status === 504) return 'unreachable'
  return status === undefined && unanswered(error) ? 'unreachable' : 'other'
}

/** Why a sign-in failed, as the sign-in screen tells it. */
export type SignInProblem = 'wrongPassword' | 'refused' | 'serverError' | 'unreachable'

/**
 * Why a sign-in failed: the name or password (401); the profile refused from here, locked out
 * after too many tries or allowed only at home (403); the server's own fault (5xx, but 502 to
 * 504 come from the proxy in front of a server that's gone); or no Jellyfin at that address at all.
 */
export function signInProblem(error: unknown): SignInProblem {
  const status = statusOf(error)
  if (status === 401) return 'wrongPassword'
  if (status === 403) return 'refused'
  if (status !== undefined && status >= 500 && problemOf(error) !== 'unreachable') return 'serverError'
  return 'unreachable'
}

/** Answers that won't change by asking again: signed out, not allowed, not there. */
const FINAL: Problem[] = ['signedOut', 'notFound', 'forbidden']

/**
 * Whether a failed query is asked again: once more for a hiccup, never for an answer that won't
 * change. React Query's `retry` takes it as it is.
 */
export function shouldRetry(failureCount: number, error: unknown): boolean {
  return failureCount < 1 && !FINAL.includes(problemOf(error))
}

/**
 * The words for a failed request, never a raw status or the library's own English. `server`
 * names the server where it can't be reached; `other` says a problem with no words of its own
 * the caller's way (the player's "This didn't play"), instead of the server's fault.
 */
export function describeProblem(error: unknown, t: ErrorWords, { server, other }: { server?: string; other?: string } = {}): string {
  switch (problemOf(error)) {
    case 'signedOut':
      return t.errors.signedOut
    case 'unreachable':
      return t.errors.unreachable(server ?? t.errors.theServer)
    case 'notFound':
      return t.errors.notFound
    case 'forbidden':
      return t.errors.forbidden
    case 'offline':
      return t.errors.offline
    default:
      return other ?? t.errors.other
  }
}

/**
 * Why a play couldn't start, the same on the web and the phone: offline, whatever failed (the
 * title not cached, or the stream it couldn't ask for), that's the reason; else describeProblem,
 * with the player's own words for a failure of no known kind. `online`: the client's
 * onlineManager.isOnline().
 */
export function playProblem(
  error: unknown,
  t: ErrorWords & { player: Pick<SharedWords['player'], 'cannotPlay'> },
  { online, server }: { online: boolean; server?: string },
): string {
  if (!online) return t.errors.offline
  return describeProblem(error, t, { server, other: t.player.cannotPlay })
}

/**
 * For a request whose failure the viewer needn't hear about (a progress report, a remembered
 * choice): it's still noted in the console, by what was tried and how it failed, so it can be
 * traced. Only the status and kind: the error itself carries the request, sign-in key included.
 */
export function quietly(what: string) {
  return (error: unknown): undefined => {
    const status = statusOf(error)
    console.warn(`ZonTV: ${what} failed (${problemOf(error)}${status ? `, ${status}` : ''})`)
    return undefined
  }
}
