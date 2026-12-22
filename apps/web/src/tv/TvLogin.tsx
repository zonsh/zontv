import { Alert, AlertAction, AlertDescription, AlertTitle, Button, Display, Eyebrow, Field, FieldError, FieldLabel, Form, Input, Spinner } from '@zonsh/ui'
import { AlertIcon, KeyIcon } from 'licht-icons/react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { MoonBackdrop } from '../components/MoonBackdrop'
import { useQuickConnect } from '../lib/useQuickConnect'
import { TvLogo } from '../components/TvLogo'
import { useT } from '../i18n'
import { markPicked } from '../lib/picker'
import { DEFAULT_SERVER, signInMessage, useSession } from '../lib/session'
import { useDocumentTitle } from '../lib/useDocumentTitle'
import { useExclusive } from '../lib/useExclusive'
import { QrCode } from './QrCode'
import { focusDefault, useBack, useInitialFocus } from './spatial'

/** The phone page that approves a TV's code (src/pages/Link). */
const linkAddress = (code?: string) => `${location.origin}/link${code ? `?code=${code}` : ''}`

/**
 * Signing in on a TV: mainly with a phone, as the streaming apps do. A QR code opens ZonTV's own
 * page on the phone with the code filled in, and one tap there signs the TV in as that profile
 * (Jellyfin's Quick Connect). Typing a name and password with the remote is the other way.
 */
export function TvLogin() {
  const t = useT()
  useDocumentTitle(t.login.title)
  const navigate = useNavigate()
  const from = (useLocation().state as { from?: string } | null)?.from ?? '/'
  const hasProfiles = useSession((s) => s.profiles.length > 0)
  // Signed in (by the phone, or here): on to where the visit was going, as that profile.
  const token = useSession((s) => s.session?.accessToken)
  const startToken = useRef(token)
  useEffect(() => {
    if (!token || token === startToken.current) return
    markPicked()
    navigate(from, { replace: true })
  }, [token, from, navigate])

  const { code, error, again } = useQuickConnect(DEFAULT_SERVER)
  const [typing, setTyping] = useState(false)
  useInitialFocus(true)
  // From the password form, Back goes to the choice again.
  useBack(
    useCallback(() => {
      if (!typing) return false
      setTyping(false)
      requestAnimationFrame(() => focusDefault())
      return true
    }, [typing]),
  )

  return (
    <main className="fixed inset-0 isolate flex bg-black flex-col items-center justify-center px-(--tv-gutter)">
      <MoonBackdrop />
      <TvLogo className="absolute top-14 left-(--tv-gutter)" />
      <Display as="h1" className="text-center">
        {t.tv.signIn}
      </Display>
      <p className="mt-4 text-center text-20 text-foreground-soft">{t.tv.signInLead}</p>

      <div className="mt-20 flex items-stretch gap-16">
        {/* With the phone: the QR code, the address, and the code to confirm there. */}
        <section className="flex w-[760px] items-center gap-12 rounded-[28px] bg-white/[0.04] p-12">
          {error ? (
            <Alert tone="destructive" className="w-full">
              <AlertIcon />
              <AlertTitle>{t.quickConnect.failed}</AlertTitle>
              <AlertDescription>{error.message}</AlertDescription>
              {error.again && (
                <AlertAction>
                  <Button variant="secondary" data-tv-focus="" onClick={again}>
                    {error.again}
                  </Button>
                </AlertAction>
              )}
            </Alert>
          ) : (
            <>
              <div className="flex size-[272px] shrink-0 items-center justify-center">
                {code ? <QrCode value={linkAddress(code)} size={272} /> : <Spinner size="lg" label={t.quickConnect.waiting} />}
              </div>
              <div className="flex min-w-0 flex-col">
                <Eyebrow>{t.tv.withPhone}</Eyebrow>
                <p className="mt-4 text-20 text-foreground-soft">{t.tv.scan(linkAddress().replace(/^https?:\/\//, ''))}</p>
                <p className="mt-6 text-17 text-muted-foreground">{t.tv.enterCode}</p>
                <p className="mt-2 text-36 leading-none font-semibold tracking-[0.12em]" aria-label={code}>
                  {code ? `${code.slice(0, 3)} ${code.slice(3)}` : '··· ···'}
                </p>
                <p role="status" className="mt-8 flex items-center gap-3 text-15 text-muted-foreground">
                  <Spinner size="sm" aria-hidden />
                  {t.quickConnect.waiting}
                </p>
              </div>
            </>
          )}
        </section>

        <div className="flex flex-col items-center justify-center gap-4 text-15 text-muted-foreground" aria-hidden>
          <span className="w-px flex-1 bg-white/12" />
          {t.tv.or}
          <span className="w-px flex-1 bg-white/12" />
        </div>

        {/* With the remote: a name and a password, typed on the TV's keyboard. */}
        <section className="flex w-[520px] flex-col justify-center rounded-[28px] bg-white/[0.04] p-12">
          {typing ? <PasswordForm /> : <RemoteChoice onChoose={() => setTyping(true)} />}
        </section>
      </div>

      {hasProfiles && (
        <Button variant="ghost" data-tv-focus="" className="mt-14" onClick={() => navigate('/profiles', { state: { from } })}>
          {t.profiles.backToProfiles}
        </Button>
      )}
    </main>
  )
}

function RemoteChoice({ onChoose }: { onChoose: () => void }) {
  const t = useT()
  return (
    <>
      <Eyebrow>{t.tv.withRemote}</Eyebrow>
      <p className="mt-4 text-20 text-foreground-soft">{t.tv.withRemoteLead}</p>
      <Button
        variant="secondary"
        data-tv-focus=""
        data-tv-default=""
        className="mt-10 self-start"
        onClick={() => {
          onChoose()
          // Into the form at its first empty field.
          requestAnimationFrame(() => document.querySelector<HTMLInputElement>('main input[name="username"]')?.focus())
        }}
      >
        <KeyIcon />
        {t.tv.withPassword}
      </Button>
    </>
  )
}

function PasswordForm() {
  const t = useT()
  const signIn = useSession((s) => s.signIn)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [server, setServer] = useState(DEFAULT_SERVER)
  // One sign-in at a time: a second OK would send the same wrong password twice, and both count
  // toward the server's lockout.
  const { run: submit, pending } = useExclusive(async (values: Record<string, string | undefined>) => {
    const { username = '', password = '' } = values
    setErrors({})
    try {
      await signIn(server, username, password)
    } catch (err) {
      const { field, message } = signInMessage(err, t, { server, username, wrongPassword: t.login.wrongPassword })
      setErrors({ [field]: message })
    }
  })
  return (
    <Form errors={errors} onFormSubmit={submit}>
      <Field name="username">
        <FieldLabel>{t.login.username}</FieldLabel>
        <Input required autoComplete="username" autoCapitalize="none" spellCheck={false} data-tv-focus="" />
        <FieldError match="valueMissing">{t.login.usernameMissing}</FieldError>
        {errors.username && <FieldError match>{errors.username}</FieldError>}
      </Field>
      <Field name="password">
        <FieldLabel>{t.login.password}</FieldLabel>
        <Input type="password" autoComplete="current-password" data-tv-focus="" />
        {errors.password && <FieldError match>{errors.password}</FieldError>}
      </Field>
      {/* Another server than this one's own: rare on a TV, so last. */}
      <Field name="server">
        <FieldLabel>{t.login.server}</FieldLabel>
        <Input required inputMode="url" autoCapitalize="none" spellCheck={false} value={server} onValueChange={setServer} data-tv-focus="" />
        {errors.server && <FieldError match>{errors.server}</FieldError>}
      </Field>
      <Button type="submit" data-tv-focus="" loading={pending} loadingLabel={t.login.signingIn} className="self-start">
        {t.login.submit}
      </Button>
    </Form>
  )
}
