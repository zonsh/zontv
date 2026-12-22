import type { ActivityLogEntryQueryResult, ItemCounts, SessionInfoDto, TaskInfo } from '@jellyfin/sdk/lib/generated-client/models'
import { getLibraryApi } from '@jellyfin/sdk/lib/utils/api/library-api'
import { getScheduledTaskApi } from '@jellyfin/sdk/lib/utils/api/scheduled-task-api'
import { getSessionApi } from '@jellyfin/sdk/lib/utils/api/session-api'
import { getSystemApi } from '@jellyfin/sdk/lib/utils/api/system-api'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { useMe } from './profile'
import { getApi } from './session'
import { idOf, keys } from '@zontv/core'

/** How often the server page looks again while it's open. */
const REFRESH_MS = 10_000

/** Whether the profile watching now runs the server. */
export function useIsAdmin(): boolean {
  return !!useMe().data?.Policy?.IsAdministrator
}

/** Everyone playing something right now, on any app, the newest first. */
export function useSessions() {
  return useQuery({
    queryKey: keys.admin('sessions'),
    refetchInterval: REFRESH_MS,
    queryFn: async (): Promise<SessionInfoDto[]> => {
      const { data } = await getSessionApi(getApi()).getSessions({ activeWithinSeconds: 960 })
      return data.filter((s) => s.NowPlayingItem).sort((a, b) => (b.LastActivityDate ?? '').localeCompare(a.LastActivityDate ?? ''))
    },
  })
}

/** How many films, series and episodes the libraries hold: counted by the server, rarely changing. */
export function useLibraryCounts() {
  return useQuery({
    queryKey: keys.admin('counts'),
    staleTime: 5 * 60_000,
    queryFn: async (): Promise<ItemCounts> => (await getLibraryApi(getApi()).getItemCounts({})).data,
  })
}

/** The server's scheduled tasks that are running now (scans, thumbnails, subtitles). */
export function useRunningTasks() {
  return useQuery({
    queryKey: keys.admin('tasks'),
    refetchInterval: REFRESH_MS,
    queryFn: async (): Promise<TaskInfo[]> => {
      const { data } = await getScheduledTaskApi(getApi()).getTasks({ isHidden: false })
      return data.filter((task) => task.State === 'Running' || task.State === 'Cancelling')
    },
  })
}

/** What happened on the server, the newest first: who played what, signed in or failed to, plugins. */
export function useActivity(limit: number) {
  return useQuery({
    queryKey: keys.admin('activity', limit),
    refetchInterval: REFRESH_MS,
    placeholderData: keepPreviousData,
    queryFn: async (): Promise<ActivityLogEntryQueryResult> => (await getSystemApi(getApi()).getLogEntries({ limit })).data,
  })
}

export async function stopTask(task: TaskInfo): Promise<void> {
  await getScheduledTaskApi(getApi()).stopTask({ taskId: idOf(task) })
}

/** Every library looked through again for new and changed files. */
export async function scanLibraries(): Promise<void> {
  await getLibraryApi(getApi()).refreshLibrary()
}
