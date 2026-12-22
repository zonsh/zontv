import { describeProblem, quickConnect, QuickConnectError } from '@zontv/core'
import { useEffect, useState } from 'react'
import { adopt, createApi } from './session'
import { getWords } from './words'

/** A Quick Connect code for this device, watched until someone approves it, which signs it in as them (core's quickConnect). */
export function useQuickConnect(server: string | undefined) {
  const [code, setCode] = useState<string>()
  const [error, setError] = useState<{ message: string; again?: string }>()
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (!server) return
    const stop = new AbortController()
    quickConnect(createApi(server), { onCode: setCode, signal: stop.signal })
      .then((result) => result && !stop.signal.aborted && adopt(server, result))
      .catch((problem: unknown) => {
        if (stop.signal.aborted) return
        const t = getWords()
        const reason = problem instanceof QuickConnectError ? problem.reason : 'failed'
        if (reason === 'disabled') setError({ message: t.signIn.codeDisabled })
        else if (reason === 'expired') setError({ message: t.signIn.codeExpired, again: t.signIn.newCode })
        else setError({ message: describeProblem(problem instanceof QuickConnectError ? problem.cause : problem, t, { server }), again: t.errors.retry })
      })
    return () => stop.abort()
  }, [server, attempt])

  const again = () => {
    setError(undefined)
    setCode(undefined)
    setAttempt((n) => n + 1)
  }
  return { code, error, again }
}
