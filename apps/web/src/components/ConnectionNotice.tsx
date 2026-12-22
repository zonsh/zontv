import { useQueryClient } from '@tanstack/react-query'
import { Alert, AlertAction, AlertDescription, AlertTitle, Button } from '@zonsh/ui'
import { CloudOffIcon, WifiOffIcon } from 'licht-icons/react'
import { useEffect, useSyncExternalStore } from 'react'
import { useT } from '../i18n'
import { useConnection } from '../lib/connection'
import { serverName } from '../lib/session'

/** How often the app tries again while the server is out of reach. */
const RETRY_MS = 15_000

/** Whether the device has a network at all, as the browser knows it. */
function useOnline() {
  return useSyncExternalStore(
    (onChange) => {
      window.addEventListener('online', onChange)
      window.addEventListener('offline', onChange)
      return () => {
        window.removeEventListener('online', onChange)
        window.removeEventListener('offline', onChange)
      }
    },
    () => navigator.onLine,
  )
}

/**
 * The device offline (a train, a lift): requests wait for the network rather than fail, so the
 * page would stay empty without a word. Said as the device's state, not blamed on the server;
 * what waits goes on by itself once the network is back.
 *
 * While the server is out of reach (asleep, or the way to it down): says so over the page and
 * keeps trying, also when the device comes back online or the page into view, until it answers.
 */
export function ConnectionNotice() {
  const t = useT()
  const qc = useQueryClient()
  const unreachable = useConnection((s) => s.unreachable)
  const online = useOnline()

  useEffect(() => {
    if (!unreachable) return
    const retry = () => {
      if (!document.hidden) qc.refetchQueries({ type: 'active' })
    }
    const timer = setInterval(retry, RETRY_MS)
    window.addEventListener('online', retry)
    document.addEventListener('visibilitychange', retry)
    return () => {
      clearInterval(timer)
      window.removeEventListener('online', retry)
      document.removeEventListener('visibilitychange', retry)
    }
  }, [unreachable, qc])

  if (!online)
    return (
      <div className="fixed inset-x-0 top-[calc(env(safe-area-inset-top)+5rem)] z-40 mx-auto w-full max-w-xl px-6">
        {/* A status of its own (zon/ui's Alert), read out once. */}
        <Alert className="nav-glass rounded-2xl border-0">
          <WifiOffIcon />
          <AlertTitle>{t.connection.offline}</AlertTitle>
          <AlertDescription>{t.errors.offline}</AlertDescription>
        </Alert>
      </div>
    )
  if (!unreachable) return null
  return (
    <div role="status" className="fixed inset-x-0 top-[calc(env(safe-area-inset-top)+5rem)] z-40 mx-auto w-full max-w-xl px-6">
      <Alert tone="destructive" className="nav-glass rounded-2xl border-0">
        <CloudOffIcon />
        <AlertTitle>{t.connection.unreachable}</AlertTitle>
        <AlertDescription>{t.errors.unreachable(serverName() ?? t.errors.theServer)}</AlertDescription>
        <AlertAction>
          <Button size="sm" variant="secondary" onClick={() => qc.refetchQueries({ type: 'active' })}>
            {t.errors.retry}
          </Button>
        </AlertAction>
      </Alert>
    </div>
  )
}
