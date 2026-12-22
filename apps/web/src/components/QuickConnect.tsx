import { Alert, AlertAction, AlertDescription, AlertTitle, Button, Eyebrow, FormActions, Spinner } from '@zonsh/ui'
import { AlertIcon } from 'licht-icons/react'
import { useT } from '../i18n'
import { useQuickConnect } from '../lib/useQuickConnect'

/** Sign in by approving a code from another, already signed-in Jellyfin client. */
export function QuickConnect({ server, onCancel }: { server: string; onCancel: () => void }) {
  const t = useT()
  const { code, error, again } = useQuickConnect(server)

  return (
    <div>
      {error ? (
        <Alert tone="destructive">
          <AlertIcon />
          <AlertTitle>{t.quickConnect.failed}</AlertTitle>
          <AlertDescription>{error.message}</AlertDescription>
          {error.again && (
            <AlertAction>
              <Button
                size="sm"
                variant="secondary"
                onClick={again}
              >
                {error.again}
              </Button>
            </AlertAction>
          )}
        </Alert>
      ) : (
        <>
          <p className="text-15 text-foreground-soft">{t.quickConnect.instructions}</p>
          <Eyebrow className="mt-6">{t.quickConnect.code}</Eyebrow>
          <p className="mt-2 font-mono text-36 leading-none tracking-[0.2em]">{code ?? '······'}</p>
          <p role="status" className="mt-6 flex items-center gap-2 text-13 text-muted-foreground">
            <Spinner size="sm" aria-hidden />
            {t.quickConnect.waiting}
          </p>
        </>
      )}
      <FormActions align="start" className="mt-6">
        <Button type="button" variant="link" onClick={onCancel}>
          {t.quickConnect.usePassword}
        </Button>
      </FormActions>
    </div>
  )
}
