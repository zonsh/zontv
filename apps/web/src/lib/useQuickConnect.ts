import { getAuthenticationApi } from '@jellyfin/sdk/lib/utils/api/authentication-api'
import { useEffect, useState } from 'react'
import { getT } from '../i18n'
import { describeProblem, problemOf, statusOf } from './errors'
import { clientFor, normalizeServerUrl, signInClient, useSession } from './session'

const POLL_MS = 3000

/**
 * A Quick Connect code for this device, asked of the server and watched until someone signed in
 * elsewhere approves it, which signs this device in as them. `again` starts over with a new code.
 */
export function useQuickConnect(server: string) {
  const adopt = useSession((s) => s.adopt)
  const [code, setCode] = useState<string>()
  // What went wrong, and what the button to start over says; none where starting over can't help
  // (Quick Connect turned off on the server).
  const [error, setError] = useState<{ message: string; again?: string }>()
  // Counts the viewer's fresh starts: each asks the server for a new code.
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const base = normalizeServerUrl(server)
    const auth = getAuthenticationApi(clientFor(base))
    let timer: ReturnType<typeof setTimeout> | undefined
    let cancelled = false

    // One ask at a time, the next only once this one has answered: a slow answer is never
    // overtaken, and the code is never redeemed twice.
    const poll = (secret: string) => async () => {
      try {
        const state = await auth.getQuickConnectState({ secret })
        if (cancelled) return
        if (state.data.Authenticated) {
          const result = await getAuthenticationApi(await signInClient(base)).authenticateWithQuickConnect({ quickConnectDto: { Secret: secret } })
          if (!cancelled) adopt(base, result.data)
          return
        }
      } catch (error) {
        if (cancelled) return
        // The server no longer knows the code: it expired. Anything else (a dropped request on
        // mobile data) is asked again on the next tick.
        const status = statusOf(error)
        if (status === 401 || status === 404) return setError({ message: getT().quickConnect.expired, again: getT().quickConnect.newCode })
      }
      timer = setTimeout(poll(secret), POLL_MS)
    }

    auth
      .initiateQuickConnect()
      .then(({ data }) => {
        if (cancelled || !data.Secret) return
        setCode(data.Code ?? undefined)
        timer = setTimeout(poll(data.Secret), POLL_MS)
      })
      .catch((error: unknown) => {
        if (cancelled) return
        // Turned off answers no, forbidden or not there; a server out of reach is said as such.
        const t = getT()
        const problem = problemOf(error)
        setError(
          problem === 'signedOut' || problem === 'forbidden' || problem === 'notFound'
            ? { message: t.quickConnect.disabled }
            : { message: describeProblem(error, t, { server: base }), again: t.errors.retry },
        )
      })

    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [server, adopt, attempt])

  const again = () => {
    setError(undefined)
    setCode(undefined)
    setAttempt((n) => n + 1)
  }
  return { code, error, again }
}
