import type { Api } from '@jellyfin/sdk'
import { MediaSegmentType, type MediaSegmentDto } from '@jellyfin/sdk/lib/generated-client/models'
import { getMediaSegmentApi } from '@jellyfin/sdk/lib/utils/api/media-segment-api'
import { TICKS_PER_MS } from './format'
import type { Segment } from './shapes'

/** The segments a player offers to skip, by the server's names for them. */
const KINDS: Partial<Record<MediaSegmentType, Segment['kind']>> = {
  [MediaSegmentType.Intro]: 'intro',
  [MediaSegmentType.Recap]: 'recap',
  [MediaSegmentType.Outro]: 'credits',
}

/** The server's segments asked for: the ones a player can skip. */
const SEGMENT_TYPES = [MediaSegmentType.Intro, MediaSegmentType.Recap, MediaSegmentType.Outro]

/** The skippable parts among the server's segments (from a plugin such as Intro Skipper), in milliseconds. */
export function segmentsOf(items: MediaSegmentDto[]): Segment[] {
  return items.flatMap((s) => {
    const kind = s.Type ? KINDS[s.Type] : undefined
    if (!kind || s.StartTicks == null || s.EndTicks == null) return []
    return [{ kind, startMs: s.StartTicks / TICKS_PER_MS, endMs: s.EndTicks / TICKS_PER_MS }]
  })
}

/** An episode's skippable parts. */
export async function fetchSegments(api: Api, itemId: string, signal?: AbortSignal): Promise<Segment[]> {
  const { data } = await getMediaSegmentApi(api).getItemSegments({ itemId, includeSegmentTypes: SEGMENT_TYPES }, { signal })
  return segmentsOf(data.Items ?? [])
}
