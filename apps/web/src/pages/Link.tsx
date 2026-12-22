import { getAuthenticationApi } from '@jellyfin/sdk/lib/utils/api/authentication-api'
import { Button, Display, Field, FieldError, FieldLabel, Form, OtpField } from '@zonsh/ui'
import { CheckCircleIcon } from 'licht-icons/react'
import { useState } from 'react'
import { Link as RouterLink, useNavigate, useSearchParams } from 'react-router'
import { MoonBackdrop } from '../components/MoonBackdrop'
import { TvLogo } from '../components/TvLogo'
import { useT } from '../i18n'
import { describeProblem, statusOf } from '../lib/errors'
import { getApi, useSession } from '../lib/session'
import { useDocumentTitle } from '../lib/useDocumentTitle'
import { useExclusive } from '../lib/useExclusive'

const CODE_LENGTH = 6

/**
 * Signs a TV in from the phone: the TV's QR code opens this page with its code filled in, and one
 * tap signs the TV in as the profile watching here (Jellyfin's Quick Connect, approved by this
 * profile for itself). Typed in by hand, the code works the same.
 */
export function Link() {
  const t = useT()
  useDocumentTitle(t.link.title)
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const name = useSession((s) => s.session?.userName) ?? ''
  const [code, setCode] = useState(() => (params.get('code') ?? '').replace(/\D/g, '').slice(0, CODE_LENGTH))
  const [error, setError] = useState<string>()
  const [done, setDone] = useState(false)

  const { run: confirm, pending } = useExclusive(async () => {
    setError(undefined)
    try {
      const { data } = await getAuthenticationApi(getApi()).authorizeQuickConnect({ code })
      if (data) setDone(true)
      else setError(t.link.unknownCode)
    } catch (err) {
      // The server answers an unknown or expired code with "not found" (or "bad request").
      const status = statusOf(err)
      setError(status === 404 || status === 400 ? t.link.unknownCode : describeProblem(err, t))
    }
  })

  return (
    <main className="relative isolate flex min-h-dvh flex-col items-center justify-center px-6 py-16">
      <MoonBackdrop />
      <div className="flex w-full max-w-sm flex-col gap-8">
        <TvLogo />
        {done ? (
          <div role="status" className="flex flex-col gap-4">
            <CheckCircleIcon className="size-10" aria-hidden />
            <Display as="h1">{t.link.done}</Display>
            <p className="text-17 text-foreground-soft">{t.link.doneHint(name)}</p>
            <Button className="mt-4 self-start" nativeButton={false} render={<RouterLink to="/" />}>
              {t.link.home}
            </Button>
          </div>
        ) : (
          <>
            <div className="flex flex-col gap-3">
              <Display as="h1">{t.link.title}</Display>
              <p className="text-17 text-foreground-soft">{t.link.description(name)}</p>
            </div>
            <Form errors={error ? { code: error } : {}} onFormSubmit={() => void confirm()}>
              <Field name="code">
                <FieldLabel>{t.link.code}</FieldLabel>
                <OtpField
                  length={CODE_LENGTH}
                  groupSize={3}
                  size="lg"
                  value={code}
                  autoFocus={!code}
                  onValueChange={(next) => {
                    setCode(next)
                    setError(undefined)
                  }}
                />
                {error && <FieldError match>{error}</FieldError>}
              </Field>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <Button type="submit" disabled={code.length < CODE_LENGTH} loading={pending} loadingLabel={t.link.confirming}>
                  {t.link.confirm}
                </Button>
                {/* The TV signs in as whoever is watching here: another profile first, if that's not right. */}
                <Button
                  type="button"
                  variant="link"
                  onClick={() => navigate('/profiles', { state: { from: `/link?code=${code}`, back: true } })}
                >
                  {t.link.otherProfile}
                </Button>
              </div>
            </Form>
          </>
        )}
      </div>
    </main>
  )
}
