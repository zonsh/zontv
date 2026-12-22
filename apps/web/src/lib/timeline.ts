import type { BaseItemDto } from '@jellyfin/sdk/lib/generated-client/models'
import { ItemFields } from '@jellyfin/sdk/lib/generated-client/models'
import { queryOptions, useQuery } from '@tanstack/react-query'
import type { VideoPreview, VideoSegment } from '@zonsh/ui'
import { useT } from '../i18n'
import { getApi, viewer } from './session'
import { nextEpisodeOptions, segmentsOptions, signedUrl } from '@zontv/core'

/**
 * The timeline's stills, from the server's trickplay sheets: grids of small frames taken every
 * few seconds (Dashboard → Libraries → trickplay). The smallest set is plenty for a preview.
 */
export function trickplayPreviews(item: BaseItemDto, mediaSourceId: string): ((time: number) => VideoPreview | undefined) | undefined {
  const sets = item.Trickplay?.[mediaSourceId] ?? Object.values(item.Trickplay ?? {})[0]
  const info = Object.values(sets ?? {}).sort((a, b) => (a.Width ?? 0) - (b.Width ?? 0))[0]
  const { Width: width, Height: height, TileWidth: columns, TileHeight: rows, ThumbnailCount: count, Interval: interval } = info ?? {}
  if (!width || !height || !columns || !rows || !count || !interval) return undefined

  const api = getApi()
  const perSheet = columns * rows
  return (time) => {
    const index = Math.min(count - 1, Math.max(0, Math.floor((time * 1000) / interval)))
    const tile = index % perSheet
    return {
      src: signedUrl(api, `/Videos/${item.Id}/Trickplay/${width}/${Math.floor(index / perSheet)}.jpg`, { mediaSourceId }),
      width,
      height,
      x: (tile % columns) * width,
      y: Math.floor(tile / columns) * height,
    }
  }
}

interface SkipOptions {
  /** Plays the next episode, offered over the credits. */
  playNext?: () => void
  /** The next episode starts by itself after a countdown over the credits. */
  autoplay?: boolean
  /** Intros skip themselves as playback reaches them. */
  skipIntros?: boolean
}

/**
 * Intros and recaps the server knows of (from a segment plugin such as Intro Skipper), as skips;
 * with a next episode, the credits too, offered as that episode.
 */
export function useSkips(itemId: string | undefined, { playNext, autoplay, skipIntros }: SkipOptions = {}) {
  const t = useT()
  const segments = useSegments(itemId)
  // Core's segments, in zon/ui's player's shape (seconds).
  return segments.data?.flatMap((s): VideoSegment[] => {
    const start = s.startMs / 1000
    const end = s.endMs / 1000
    if (s.kind === 'credits')
      return playNext ? [{ start, end, label: t.player.nextEpisode, onSkip: playNext, auto: autoplay ? 'countdown' : undefined }] : []
    const auto = skipIntros && s.kind === 'intro' ? 'now' : undefined
    return [{ start, end, label: t.player.skip[s.kind], auto }]
  })
}

function useSegments(itemId: string | undefined) {
  return useQuery({ ...segmentsOptions(getApi, itemId), enabled: !!itemId })
}

/**
 * The episode after this one in its series, by core's rule (shared with the app): the next of its
 * kind in the server's order; null for the last one or a film. With its file's streams, so its
 * subtitles can be prepared before it plays.
 */
export function nextEpisodeQuery(item: BaseItemDto | undefined) {
  const seriesId = item?.Type === 'Episode' ? item.SeriesId : undefined
  return queryOptions({
    ...nextEpisodeOptions(viewer, item, undefined, { fields: [ItemFields.MediaSources] }),
    enabled: !!seriesId,
  })
}

export function useNextEpisode(item: BaseItemDto | undefined) {
  return useQuery(nextEpisodeQuery(item))
}
