import { Button, CardDescription, CardHeader, CardTitle, Field, FieldError, FieldLabel, Form, FormActions, Input } from '@zonsh/ui'
import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { MoonBackdrop } from '../components/MoonBackdrop'
import { QuickConnect } from '../components/QuickConnect'
import { TvLogo } from '../components/TvLogo'
import { useT } from '../i18n'
import { markPicked } from '../lib/picker'
import { DEFAULT_SERVER, signInMessage, useSession } from '../lib/session'
import { useExclusive } from '../lib/useExclusive'
import { useDocumentTitle } from '../lib/useDocumentTitle'

type Errors = Record<string, string>

export function Login() {
  const t = useT()
  const signIn = useSession((s) => s.signIn)
  useDocumentTitle(t.login.title)
  const navigate = useNavigate()
  const from = (useLocation().state as { from?: string } | null)?.from ?? '/'
  const hasProfiles = useSession((s) => s.profiles.length > 0)
  // Signed in (here, or by Quick Connect): on to where the visit was going, as that profile.
  const token = useSession((s) => s.session?.accessToken)
  const startToken = useRef(token)
  useEffect(() => {
    if (!token || token === startToken.current) return
    markPicked()
    navigate(from, { replace: true })
  }, [token, from, navigate])
  const [server, setServer] = useState(DEFAULT_SERVER)
  const [errors, setErrors] = useState<Errors>({})
  const [quickConnect, setQuickConnect] = useState(false)

  // One sign-in at a time: a second Enter or a double click would send the same wrong password
  // twice, and both count toward the server's lockout.
  const { run: submit, pending } = useExclusive(async (values: Record<string, string | undefined>) => {
    const { server = '', username = '', password = '' } = values
    setErrors({})
    try {
      await signIn(server, username, password)
    } catch (err) {
      const { field, message } = signInMessage(err, t, { server, username, wrongPassword: t.login.wrongPassword })
      setErrors({ [field]: message })
    }
  })

  return (
    <main className="relative isolate flex min-h-dvh flex-col items-center justify-center gap-6 px-6 py-16">
      <MoonBackdrop />
      {/* The form on the page itself, no card around it. */}
      <div className="flex w-full max-w-sm flex-col gap-6">
        <CardHeader>
          <TvLogo className="mb-6" />
          <CardTitle render={<h1 />}>{t.login.title}</CardTitle>
          <CardDescription>{t.login.description}</CardDescription>
        </CardHeader>

        {quickConnect ? (
          <QuickConnect server={server} onCancel={() => setQuickConnect(false)} />
        ) : (
          <Form errors={errors} onFormSubmit={submit}>
            <Field name="server">
              <FieldLabel>{t.login.server}</FieldLabel>
              {/* Text, not url: an address typed without https:// is fine, and gets it on the way. */}
              <Input required inputMode="url" autoCapitalize="none" spellCheck={false} autoComplete="url" value={server} onValueChange={setServer} />
              <FieldError match="valueMissing">{t.login.serverMissing}</FieldError>
              {errors.server && <FieldError match>{errors.server}</FieldError>}
            </Field>
            <Field name="username">
              <FieldLabel>{t.login.username}</FieldLabel>
              <Input required autoComplete="username" autoFocus />
              <FieldError match="valueMissing">{t.login.usernameMissing}</FieldError>
            </Field>
            <Field name="password">
              <FieldLabel>{t.login.password}</FieldLabel>
              <Input type="password" autoComplete="current-password" />
              {errors.password && <FieldError match>{errors.password}</FieldError>}
            </Field>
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
      {hasProfiles && (
        <Button variant="link" onClick={() => navigate('/profiles', { state: { from } })}>
          {t.profiles.backToProfiles}
        </Button>
      )}
    </main>
  )
}
