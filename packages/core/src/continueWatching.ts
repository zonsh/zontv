import { ItemSortBy, SortOrder, type BaseItemDto, type ItemFields } from '@jellyfin/sdk/lib/generated-client/models'
import { getLibraryApi } from '@jellyfin/sdk/lib/utils/api/library-api'
import { getShowApi } from '@jellyfin/sdk/lib/utils/api/show-api'
import { CARD_IMAGE_TYPES } from './artwork'
import { isSpecial, type Viewer } from './episodes'
import { idOf } from './ids'
import { parseServerDate } from './format'
import { fetchProfilePrefs } from './profilePrefs'

/**
 * "Continue watching": titles in progress and each show's next episode, one entry per show, the
 * most recently watched first, worked out the same way on every client.
 */

/** Episodes seen this close before the last one were seen with it (a season marked as seen at once). */
export const SEEN_TOGETHER_MS = 60_000
/** The shows watched most recently, whose next episode is worked out here rather than taken from the server. */
const RECENT_SHOWS = 20
/** Enough episodes to find the next one after the last watched, almost always: a few, without pictures. */
const AFTER_LIMIT = 5
/** Where those were all seen along with it (a season marked at once), a longer look. */
const AFTER_LIMIT_LONG = 40

/**
 * The episode after the one watched last. The server's Next Up goes on from the furthest episode
 * ever seen instead, so a rewatch, or a finale seen early, would leave nothing after the one just
 * finished. An episode seen before that one doesn't count against it (a rewatch goes on through
 * it); one seen along with it does. Specials are passed over. For Continue watching and a show's
 * Play: the player's next episode is nextInOrder's, which goes on from where it is.
 *
 * Asked for lean (a few episodes, no pictures, only what this needs): `fields` asks for it as a
 * card (what the caller shows of it, and a card's pictures), or the caller loads the cards of
 * those it keeps at once (continueWatching).
 */
async function episodeAfter(
  { api, userId }: Viewer,
  last: BaseItemDto,
  { signal, fields }: { signal?: AbortSignal; fields?: ItemFields[] } = {},
): Promise<BaseItemDto | null> {
  const lastAt = parseServerDate(last.UserData?.LastPlayedDate)
  const seenWithLast = (e: BaseItemDto) => !!e.UserData?.Played && lastAt - parseServerDate(e.UserData.LastPlayedDate) < SEEN_TOGETHER_MS
  const look = async (limit: number) => {
    const { data } = await getShowApi(api).getEpisodes(
      { seriesId: last.SeriesId ?? '', userId, startItemId: idOf(last), limit, isMissing: false, fields, ...(fields ? CARD_IMAGE_TYPES : { enableImages: false }) },
      { signal },
    )
    const items = data.Items ?? []
    return { found: items.find((e) => e.Id !== last.Id && !isSpecial(e) && !seenWithLast(e)) ?? null, full: items.length >= limit }
  }
  const first = await look(AFTER_LIMIT)
  return first.found || !first.full ? first.found : (await look(AFTER_LIMIT_LONG)).found
}

/** Whether `next` is the very next episode after `last`, so there is nothing to ask. */
export const follows = (next: BaseItemDto, last: BaseItemDto) =>
  next.ParentIndexNumber === last.ParentIndexNumber && last.IndexNumber != null && next.IndexNumber === last.IndexNumber + 1

/** Each show's most recently watched episode, from episodes sorted by when they were played, newest first. */
export function lastWatchedByShow(played: BaseItemDto[]): Map<string, BaseItemDto> {
  const lastOf = new Map<string, BaseItemDto>()
  for (const e of played) if (e.SeriesId && e.UserData?.LastPlayedDate && !lastOf.has(e.SeriesId)) lastOf.set(e.SeriesId, e)
  return lastOf
}

export interface ContinueInput {
  /** Titles in progress (the server's resume list). */
  resume: BaseItemDto[]
  /** The server's next episodes, per show. */
  nextUp: BaseItemDto[]
  /** Each recent show's next episode as worked out here (null: none), by series id. */
  after: Map<string | null | undefined, BaseItemDto | null>
  /** Each show's last watched episode, by series id. */
  lastOf: Map<string, BaseItemDto>
  /** Shows taken out of the row, and since when. */
  hidden: Map<string, string>
}

/**
 * The row from its parts: in progress and next episodes, the most recently watched first, one
 * per show. A show taken out stays out until one of its episodes is watched after that; a title
 * in progress always shows.
 */
export function continueRow({ resume, nextUp, after, lastOf, hidden }: ContinueInput): BaseItemDto[] {
  const lastWatched = (seriesId: string | null | undefined) => (seriesId && lastOf.get(seriesId)?.UserData?.LastPlayedDate) || ''
  const nextEpisodes = [...[...after.values()].flatMap((item) => (item ? [item] : [])), ...nextUp.filter((item) => !after.has(item.SeriesId))]
  const shown = (seriesId: string | null | undefined, at: string) => {
    const since = seriesId ? hidden.get(seriesId) : undefined
    return !since || parseServerDate(at) > parseServerDate(since)
  }
  const entries = [
    ...resume.map((item) => ({ item, at: item.UserData?.LastPlayedDate ?? '', resumed: true })),
    ...nextEpisodes.map((item) => ({ item, at: lastWatched(item.SeriesId), resumed: false })),
  ]
    .filter(({ item, at, resumed }) => resumed || shown(item.SeriesId, at))
    .sort((a, b) => b.at.localeCompare(a.at) || Number(b.resumed) - Number(a.resumed))

  const seen = new Set<string>()
  return entries.flatMap(({ item }) => {
    const key = item.SeriesId ?? idOf(item)
    if (seen.has(key)) return []
    seen.add(key)
    return [item]
  })
}

/**
 * How long both clients' Continue watching counts as current: not asked again each time the tab
 * or the app comes back to the front, as working it out takes a couple of dozen requests (on the
 * phone often over mobile data). A playback's end asks it again anyway (refreshWatchState).
 */
export const CONTINUE_FRESH_MS = 5 * 60_000

/** What to watch next, in one row, with `fields` on each card and only the pictures a card shows (CARD_IMAGE_TYPES). */
export async function continueWatching(viewer: Viewer, { signal, fields = [] }: { signal?: AbortSignal; fields?: ItemFields[] } = {}): Promise<BaseItemDto[]> {
  const { api, userId } = viewer
  const [resume, nextUp, played, hidden] = await Promise.all([
    getLibraryApi(api).getResumeItems({ userId, limit: 30, mediaTypes: ['Video'], fields, ...CARD_IMAGE_TYPES }, { signal }),
    getShowApi(api).getNextUp({ userId, limit: 30, fields, enableResumable: false, ...CARD_IMAGE_TYPES }, { signal }),
    getLibraryApi(api).getItems(
      {
        userId,
        recursive: true,
        includeItemTypes: ['Episode'],
        sortBy: [ItemSortBy.DatePlayed],
        sortOrder: [SortOrder.Descending],
        filters: ['IsPlayed'],
        limit: 200,
        enableImages: false,
      },
      { signal },
    ),
    fetchProfilePrefs(viewer, signal)
      .then((prefs) => prefs.hidden)
      .catch(() => new Map<string, string>()),
  ])

  const lastOf = lastWatchedByShow(played.data.Items ?? [])
  const serverNext = new Map((nextUp.data.Items ?? []).map((item) => [item.SeriesId, item]))
  // The recent shows go on from their last episode; the server's answer stands where it already does.
  const after = new Map(
    await Promise.all(
      [...lastOf.values()].slice(0, RECENT_SHOWS).map(async (last) => {
        const next = serverNext.get(last.SeriesId)
        const found = next && follows(next, last) ? next : await episodeAfter(viewer, last, { signal }).catch(() => next ?? null)
        return [last.SeriesId, found] as const
      }),
    ),
  )
  // The episodes found here came lean: their cards in one request.
  const lean = [...after.values()].filter((item): item is BaseItemDto => !!item && item !== serverNext.get(item.SeriesId))
  if (lean.length) {
    const found = await getLibraryApi(api).getItems({ userId, ids: lean.map(idOf), fields, ...CARD_IMAGE_TYPES }, { signal }).catch(() => undefined)
    const cards = new Map((found?.data.Items ?? []).map((item) => [item.Id, item]))
    for (const [series, item] of after) if (item && cards.has(item.Id)) after.set(series, cards.get(item.Id)!)
  }
  return continueRow({ resume: resume.data.Items ?? [], nextUp: nextUp.data.Items ?? [], after, lastOf, hidden })
}

/** The episode to watch next in one series, if any: one in progress, or the one after the last watched. */
export async function seriesNextUp(viewer: Viewer, seriesId: string, { signal, fields }: { signal?: AbortSignal; fields?: ItemFields[] } = {}): Promise<BaseItemDto | null> {
  const { api, userId } = viewer
  const [resume, played] = await Promise.all([
    getLibraryApi(api).getResumeItems({ userId, parentId: seriesId, limit: 1, mediaTypes: ['Video'] }, { signal }),
    getLibraryApi(api).getItems(
      {
        userId,
        parentId: seriesId,
        recursive: true,
        includeItemTypes: ['Episode'],
        sortBy: [ItemSortBy.DatePlayed],
        sortOrder: [SortOrder.Descending],
        filters: ['IsPlayed'],
        limit: 1,
      },
      { signal },
    ),
  ])
  const inProgress = resume.data.Items?.[0]
  const last = played.data.Items?.[0]
  if (inProgress && (inProgress.UserData?.LastPlayedDate ?? '') >= (last?.UserData?.LastPlayedDate ?? '')) return inProgress
  return (last && (await episodeAfter(viewer, last, { signal, fields }))) || inProgress || null
}
