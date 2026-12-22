import type { BaseItemDto } from '@jellyfin/sdk/lib/generated-client/models'
import { idOf, titlePage } from '@zontv/core'

/**
 * Where a title's page and its player are, as the web's detailsPath and watchPath: one place to
 * build them, Expo's typed routes keeping each one checked.
 *
 * An episode's page is its show's, open at the episode's season (core's titlePage, as on the web).
 */
export const titleRoute = (item: BaseItemDto) => {
  const { id, season } = titlePage(item)
  return { pathname: '/title/[id]', params: { id, ...(season && { season }) } } as const
}

/** `start`: where to start instead of the saved position, in milliseconds (0: Start over). */
export const watchRoute = (item: BaseItemDto, { start }: { start?: number } = {}) =>
  ({ pathname: '/watch/[id]', params: { id: idOf(item), ...(start !== undefined && { start: String(start) }) } }) as const

/** A genre's grid, or the whole library's (`all`), of one type or both. */
export const genreRoute = (name: string | 'all', kind?: 'movie' | 'series') => ({ pathname: '/genre/[name]', params: { name, ...(kind && { kind }) } }) as const
