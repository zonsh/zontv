import { Field, FieldError, FieldLabel, Input } from '@zonsh/ui'
import { useT } from '../i18n'

/** The password field of a password-only sign-in (see usePasswordSignIn), with whose password it is. */
export function PasswordField({ username, error }: { username: string | undefined; error: string | undefined }) {
  const t = useT()
  return (
    <>
      {/* For password managers: whose password this is. */}
      <input type="text" name="username" autoComplete="username" value={username ?? ''} readOnly hidden />
      <Field name="password">
        <FieldLabel>{t.login.password}</FieldLabel>
        <Input type="password" autoComplete="current-password" autoFocus />
        {error && <FieldError match>{error}</FieldError>}
      </Field>
    </>
  )
}
