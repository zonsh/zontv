import type { BaseItemDto } from '@jellyfin/sdk/lib/generated-client/models'
import { useQueries } from '@tanstack/react-query'
import type { VideoSeason } from '@zonsh/ui'
import { useCallback, useState } from 'react'
import { useT } from '../i18n'
import { EPISODE_STILL_WIDTH, landscapeImage } from './images'
import { episodesQuery, useSeasons } from './queries'
import { seasonEntries } from '@zontv/core'

/**
 * The series of the episode playing, for the player's episode list: every season, with the
 * episodes of the one playing and of any opened in the list, loaded as they're opened. None until
 * the season playing has come, so the list opens at it.
 */
export function useEpisodeList(item: BaseItemDto | undefined) {
  const t = useT()
  const seriesId = item?.Type === 'Episode' ? (item.SeriesId ?? undefined) : undefined
  const playingSeason = seriesId ? (item?.SeasonId ?? undefined) : undefined
  const seasons = useSeasons(seriesId)
  const [opened, setOpened] = useState<string[]>([])
  const wanted = [...new Set([playingSeason, ...opened])].filter((id): id is string => !!id)
  const results = useQueries({ queries: wanted.map((seasonId) => episodesQuery(seriesId, seasonId)) })
  const episodes = new Map(wanted.map((id, i) => [id, results[i]?.data]))

  const openSeason = useCallback((id: string) => setOpened((ids) => (ids.includes(id) ? ids : [...ids, id])), [])

  // Core's season list, in zon/ui's player's shape.
  const list: VideoSeason[] | undefined =
    playingSeason && episodes.get(playingSeason) && seasons.data
      ? seasonEntries(seasons.data, episodes, t, (e) => landscapeImage(e, EPISODE_STILL_WIDTH)).map((s) => ({
          id: s.id,
          label: s.label,
          count: s.count,
          episodes: s.episodes?.map(({ id, number, title, description, image, duration, progress }) => ({ id, number, title, description, image, duration, progress })),
        }))
      : undefined

  return { seasons: list, openSeason }
}
