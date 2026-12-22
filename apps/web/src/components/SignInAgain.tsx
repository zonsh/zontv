import type { UserDto } from '@jellyfin/sdk/lib/generated-client/models'
import { useQueryClient } from '@tanstack/react-query'
import { Button, CardDescription, CardHeader, CardTitle, Form, FormActions } from '@zonsh/ui'
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router'
import { useT } from '../i18n'
import { meQuery } from '../lib/profile'
import { onAccounts, useSession } from '../lib/session'
import { useDocumentTitle } from '../lib/useDocumentTitle'
import { MoonBackdrop } from './MoonBackdrop'
import { PasswordField } from './PasswordField'
import { usePasswordSignIn } from '../lib/usePasswordSignIn'
import { QuickConnect } from './QuickConnect'
import { TvLogo } from './TvLogo'

/**
 * The server no longer takes this profile's sign-in (signed out elsewhere, a password set or
 * changed): its password, or Quick Connect, brings it back where it was, instead of empty pages.
 */
export function SignInAgain() {
  const t = useT()
  const navigate = useNavigate()
  const session = useSession((s) => s.session)
  const signOut = useSession((s) => s.signOut)
  const [quickConnect, setQuickConnect] = useState(false)
  // An admin account is never locked, so a wrong password doesn't count down to it. Who signed in
  // is still in the cache after the server turned the sign-in down (read, not fetched again: that
  // would only be turned down too). After a reload there is nothing there, and the tries count.
  const me = useQueryClient().getQueryData<UserDto>(meQuery(session?.userId).queryKey)
  const { submit, pending, error } = usePasswordSignIn(session?.serverUrl, session?.userName, { counted: !me?.Policy?.IsAdministrator })
  useDocumentTitle(t.signInAgain.title)
  // On ZonTV's accounts it may only be this tab's key that ended (long unused): the device opens
  // the profile again, or its PIN is asked for where profiles are chosen.
  const open = useSession((s) => s.open)
  const reopens = onAccounts(session) ? session?.userId : undefined
  const [trying, setTrying] = useState(!!reopens)
  useEffect(() => {
    if (!reopens) return
    let left = false
    open(reopens)
      .catch(() => undefined)
      .then((answer) => {
        if (left) return
        if (answer && 'enter' in answer) return answer.enter()
        if (answer?.why === 'pin') return void navigate('/profiles', { replace: true })
        setTrying(false)
      })
    return () => {
      left = true
    }
  }, [reopens, open, navigate])
  if (!session || trying) return null

  return (
    <main className="relative isolate flex min-h-dvh flex-col items-center justify-center gap-6 px-6 py-16">
      <MoonBackdrop />
      {/* The form on the page itself, no card around it. */}
      <div className="flex w-full max-w-sm flex-col gap-6">
        <CardHeader>
          <TvLogo className="mb-6" />
          <CardTitle render={<h1 />}>{t.signInAgain.title}</CardTitle>
          <CardDescription>
            <strong className="font-semibold text-foreground">{session.userName}</strong> {t.signInAgain.notSignedIn}
          </CardDescription>
        </CardHeader>

        {quickConnect ? (
          <QuickConnect server={session.serverUrl} onCancel={() => setQuickConnect(false)} />
        ) : (
          <Form errors={error ? { password: error } : {}} onFormSubmit={submit}>
            <PasswordField username={session.userName} error={error} />
            <FormActions align="between">
              <Button type="button" variant="link" onClick={() => setQuickConnect(true)}>
                {t.login.useQuickConnect}
              </Button>
              <Button type="submit" loading={pending} loadingLabel={t.login.signingIn}>
                {t.login.submit}
              </Button>
            </FormActions>
          </Form>
        )}
      </div>
      <div className="flex flex-wrap justify-center gap-x-6">
        <Button variant="link" onClick={() => navigate('/profiles')}>
          {t.signInAgain.otherProfile}
        </Button>
        <Button variant="link" onClick={() => signOut()}>
          {t.signInAgain.remove}
        </Button>
      </div>
    </main>
  )
}
