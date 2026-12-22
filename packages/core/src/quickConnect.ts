import type { Api } from '@jellyfin/sdk'
import type { AuthenticationResult } from '@jellyfin/sdk/lib/generated-client/models'
import { getAuthenticationApi } from '@jellyfin/sdk/lib/utils/api/authentication-api'
import { problemOf, statusOf } from './errors'

/** How often a device waiting for its code to be approved asks whether it has been. */
export const QUICK_CONNECT_POLL_MS = 3000

/** Why a code came to nothing: `disabled` on the server, `expired` (a new one helps), or a `failed` request. */
export class QuickConnectError extends Error {
  readonly reason: 'disabled' | 'expired' | 'failed'
  readonly cause?: unknown
  constructor(reason: QuickConnectError['reason'], cause?: unknown) {
    super(reason)
    this.reason = reason
    this.cause = cause
  }
}

/** Waits between two asks; tests pass their own. */
const pause = (ms: number) => new Promise<void>((done) => setTimeout(done, ms))

/**
 * Jellyfin's Quick Connect: asks for a code, hands it to `onCode` to be shown, and waits until
 * someone signed in elsewhere approves it, which answers with their sign-in. Undefined once
 * `signal` says to stop. One ask at a time, the next only once this one has answered, so a code is
 * never redeemed twice. A dropped request is asked again; only the server not knowing the code any
 * more ends it.
 */
export async function quickConnect(
  api: Api,
  { onCode, signal, wait = pause }: { onCode: (code: string) => void; signal?: AbortSignal; wait?: (ms: number) => Promise<void> },
): Promise<AuthenticationResult | undefined> {
  const auth = getAuthenticationApi(api)
  let secret: string
  try {
    const { data } = await auth.initiateQuickConnect()
    if (signal?.aborted) return undefined
    if (!data.Secret || !data.Code) throw new Error('no code')
    secret = data.Secret
    onCode(data.Code)
  } catch (error) {
    if (signal?.aborted) return undefined
    // Turned off, it answers no, forbidden or not there.
    const problem = problemOf(error)
    throw new QuickConnectError(problem === 'signedOut' || problem === 'forbidden' || problem === 'notFound' ? 'disabled' : 'failed', error)
  }
  for (;;) {
    await wait(QUICK_CONNECT_POLL_MS)
    if (signal?.aborted) return undefined
    let approved: boolean | undefined
    try {
      approved = (await auth.getQuickConnectState({ secret })).data.Authenticated
    } catch (error) {
      const status = statusOf(error)
      if (status === 401 || status === 404) throw new QuickConnectError('expired', error)
    }
    if (signal?.aborted) return undefined
    if (!approved) continue
    try {
      return (await auth.authenticateWithQuickConnect({ quickConnectDto: { Secret: secret } })).data
    } catch (error) {
      // Approved and used up: only a new code helps.
      throw new QuickConnectError('failed', error)
    }
  }
}
