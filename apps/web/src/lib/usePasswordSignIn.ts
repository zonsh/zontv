import { useState } from 'react'
import { useT } from '../i18n'
import { signInMessage, useSession } from './session'
import { useExclusive } from './useExclusive'

/**
 * Signing in a profile this device already knows, by its password alone: a profile's password
 * dialog, and signing in again. One sign-in at a time (see Login): a second submit would count
 * twice toward the lockout. `counted: false` for an admin, whom the server never locks out.
 */
export function usePasswordSignIn(
  server: string | undefined,
  username: string | undefined,
  { onSignedIn, counted = true }: { onSignedIn?: () => void; counted?: boolean } = {},
) {
  const t = useT()
  const signIn = useSession((s) => s.signIn)
  const [error, setError] = useState<string>()
  const { run: submit, pending } = useExclusive(async (values: Record<string, string>) => {
    if (!server || !username) return
    setError(undefined)
    try {
      await signIn(server, username, values.password ?? '')
      onSignedIn?.()
    } catch (err) {
      setError(signInMessage(err, t, { server, username, wrongPassword: t.profiles.wrongPassword, counted }).message)
    }
  })
  return { submit, pending, error, clearError: () => setError(undefined) }
}
