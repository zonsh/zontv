import { useQuery, useQueryClient } from '@tanstack/react-query'
import { keys } from '@zontv/core'
import { getApi } from './session'

/**
 * "New episode" notifications (the ZonTV server's web push): whether this browser can have them,
 * whether it has them for this profile, and turning them on and off.
 */
export type PushState = 'unsupported' | 'needs-install' | 'no-server' | 'blocked' | 'off' | 'on'

const supported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window
/** An iPhone or iPad has push only for a site added to the home screen. */
const iosBrowserTab = () => /iPhone|iPad|iPod/.test(navigator.userAgent) && !(navigator as Navigator & { standalone?: boolean }).standalone

const auth = () => ({ Authorization: getApi().authorizationHeader })

async function serverKey(): Promise<string | undefined> {
  const res = await fetch('/zontv/push/key').catch(() => undefined)
  if (!res?.ok || !res.headers.get('content-type')?.includes('json')) return undefined
  return ((await res.json()) as { key: string }).key
}

async function registration() {
  return navigator.serviceWorker.register('/sw.js', { scope: '/' })
}

export function usePush() {
  const qc = useQueryClient()
  const query = useQuery({
    queryKey: keys.push(),
    queryFn: async (): Promise<PushState> => {
      if (iosBrowserTab()) return 'needs-install'
      if (!supported()) return 'unsupported'
      if (!(await serverKey())) return 'no-server'
      if (Notification.permission === 'denied') return 'blocked'
      // A browser whose push service doesn't answer (some builds have none) can't have it either.
      const sub = await registration()
        .then((reg) => reg.pushManager.getSubscription())
        .catch(() => 'unsupported' as const)
      if (sub === 'unsupported') return sub
      if (!sub) return 'off'
      const res = await fetch(`/zontv/push/status?endpoint=${encodeURIComponent(sub.endpoint)}`, { headers: auth() })
      return res.ok && ((await res.json()) as { on: boolean }).on ? 'on' : 'off'
    },
  })

  const set = async (on: boolean) => {
    const reg = await registration()
    if (on) {
      if ((await Notification.requestPermission()) !== 'granted') {
        await qc.invalidateQueries({ queryKey: keys.push() })
        return
      }
      const key = await serverKey()
      if (!key) throw new Error('no push key')
      const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: base64Url(key) }))
      const res = await fetch('/zontv/push/subscribe', { method: 'POST', headers: { ...auth(), 'Content-Type': 'application/json' }, body: JSON.stringify(sub) })
      if (!res.ok) throw new Error(`subscribe ${res.status}`)
    } else {
      const sub = await reg.pushManager.getSubscription()
      if (sub) {
        await fetch('/zontv/push/unsubscribe', { method: 'POST', headers: { ...auth(), 'Content-Type': 'application/json' }, body: JSON.stringify(sub) })
        await sub.unsubscribe()
      }
    }
    await qc.invalidateQueries({ queryKey: keys.push() })
  }
  return { state: query.data, pending: query.isPending, set }
}

function base64Url(text: string): Uint8Array<ArrayBuffer> {
  const raw = atob(text.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (text.length % 4)) % 4))
  const out = new Uint8Array(new ArrayBuffer(raw.length))
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i)
  return out
}
