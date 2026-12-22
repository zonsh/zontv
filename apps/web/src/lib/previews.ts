import { useQuery } from '@tanstack/react-query'
import { keys } from '@zontv/core'
import { useSyncExternalStore } from 'react'
import { getApi } from './session'

/**
 * The titles with a preview clip (apps/previews, on the ZonTV server): an empty set where the
 * server has none, and nothing plays.
 */
export function usePreviewIds() {
  return useQuery({
    queryKey: keys.previews(),
    staleTime: 30 * 60_000,
    retry: false,
    queryFn: async ({ signal }): Promise<ReadonlyMap<string, string>> => {
      const res = await fetch('/zontv/previews', { headers: { Authorization: getApi().authorizationHeader }, signal }).catch(() => undefined)
      if (!res?.ok || !res.headers.get('content-type')?.includes('json')) return new Map()
      const { ids, versions } = (await res.json()) as { ids: string[]; versions?: Record<string, string> }
      return new Map(ids.map((id) => [id, versions?.[id] ?? '']))
    },
  })
}

/** A clip's address: the sign-in in it, as a video element sends no header (Jellyfin's streams too). */
/** A clip's address; `version` (from the list) changes with every new clip, past the browser's day of keeping it. */
export function previewUrl(itemId: string, version = ''): string {
  return `/zontv/preview/${itemId}?api_key=${encodeURIComponent(getApi().accessToken)}${version ? `&v=${version}` : ''}`
}

const SOUND_KEY = 'zontv.previewSound'
const listeners = new Set<() => void>()

/** Previews with sound or without: off until turned on, and kept on this device once chosen. */
export function usePreviewSound(): [boolean, (on: boolean) => void] {
  const on = useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => localStorage.getItem(SOUND_KEY) === 'on',
  )
  const set = (next: boolean) => {
    localStorage.setItem(SOUND_KEY, next ? 'on' : 'off')
    for (const listener of listeners) listener()
  }
  return [on, set]
}
