import type { IncomingMessage, ServerResponse } from 'node:http'
import type { BaseItemDto, UserItemDataDto } from '@jellyfin/sdk/lib/generated-client/models'
import { continueRow, isSpecial, lastWatchedByShow, parseServerDate, SEEN_TOGETHER_MS } from '@zontv/core'
import { viewerOf, type Viewer } from './auth.ts'
import { catalogReady, itemsById, showParts, visibleTitles } from './catalog.ts'
import { admin } from './jellyfinAdmin.ts'
import { card } from './catalogRows.ts'
import { onDisk } from './library.ts'
import { profilePrefsOf } from './profiles.ts'
import { byIndex, cardPictures, shown } from './titles.ts'
import { recordOf, settled } from './userData.ts'

/**
 * "Continue watching" from ZonTV's own record: core's continueRow, fed what core's
 * continueWatching asks Jellyfin for (what's in progress, each show's last watched episode and the
 * one after it, the shows taken out of the row), worked out from the watch record, the catalogue
 * and the profile's settings. Undefined until this profile's record is in.
 */

const RESUME = 30
const PLAYED = 200

/**
 * Where the profile's home leaves libraries out (Jellyfin's "hide from Latest and Continue
 * watching", LatestItemsExcludes): those libraries' folders. Jellyfin's resume list honours it,
 * its next episodes don't; so here too.
 */
type Folder = { ItemId?: string; Locations?: string[] }
let folders: { at: number; list: Folder[] } | undefined
async function leftOutOf(user: string): Promise<string[]> {
  if (!folders || Date.now() - folders.at > 10 * 60_000) folders = { at: Date.now(), list: await admin<Folder[]>('Library/VirtualFolders') }
  const { Configuration } = await admin<{ Configuration?: { LatestItemsExcludes?: string[] } }>(`Users/${user}`)
  const out = new Set(Configuration?.LatestItemsExcludes ?? [])
  return folders.list.filter((f) => out.has(f.ItemId ?? '')).flatMap((f) => (f.Locations ?? []).map((l) => `${l.replace(/[\\/]$/, '')}\\`.toLowerCase()))
}

/** The item with the profile's mark on it: a blank one where there's none, as Jellyfin sends. */
const with_ = (item: BaseItemDto, mark: UserItemDataDto | undefined): BaseItemDto => ({
  ...item,
  UserData: mark ?? { Key: item.Id ?? '', ItemId: item.Id ?? '', PlaybackPositionTicks: 0, PlayCount: 0, IsFavorite: false, Played: false },
})

/** A card as the row shows it: an episode with a card's pictures, a film as Home's cards. */
function asCard(item: BaseItemDto, mark: UserItemDataDto | undefined): BaseItemDto {
  return with_(item.Type === 'Episode' ? cardPictures(shown(item, { ratio: true })) : card(item), mark)
}

export async function continueFor(user: string, visible: Set<string>): Promise<BaseItemDto[] | undefined> {
  const record = recordOf(user)
  if (!record) return undefined
  const items = itemsById([...record.keys()])
  const there = (i: BaseItemDto) =>
    i.LocationType !== 'Virtual' && onDisk(i.Path, i.DateCreated) && visible.has((i.Type === 'Episode' ? i.SeriesId : i.Id) ?? '')
  const playable = [...items.values()].filter((i) => (i.Type === 'Movie' || i.Type === 'Episode') && there(i))
  const mark = (i: BaseItemDto) => record.get(i.Id ?? '')
  const newestFirst = (a: BaseItemDto, b: BaseItemDto) => (mark(b)?.LastPlayedDate ?? '').localeCompare(mark(a)?.LastPlayedDate ?? '')

  // In progress, a second time through included (watched, and started again).
  const leftOut = await leftOutOf(user).catch(() => [] as string[])
  const shownAtHome = (i: BaseItemDto) => !leftOut.some((l) => i.Path?.toLowerCase().startsWith(l))
  const resume = playable
    .filter((i) => (mark(i)?.PlaybackPositionTicks ?? 0) > 0 && shownAtHome(i))
    .sort(newestFirst)
    .slice(0, RESUME)
    .map((i) => asCard(i, mark(i)))
  const played = playable
    .filter((i) => i.Type === 'Episode' && mark(i)?.Played && mark(i)?.LastPlayedDate)
    .sort(newestFirst)
    .slice(0, PLAYED)
    .map((i) => with_(i, mark(i)))
  const lastOf = lastWatchedByShow(played)

  // Each show goes on from its last watched episode: the next regular one, past those watched with it.
  const after = new Map<string | null | undefined, BaseItemDto | null>()
  for (const [series, last] of lastOf) {
    const episodes = showParts(series).episodes.filter(there).sort(byIndex)
    const lastAt = parseServerDate(last.UserData?.LastPlayedDate)
    const seenWithLast = (e: BaseItemDto) => !!mark(e)?.Played && lastAt - parseServerDate(mark(e)?.LastPlayedDate) < SEEN_TOGETHER_MS
    const at = episodes.findIndex((e) => e.Id === last.Id)
    const next = at < 0 ? undefined : episodes.slice(at + 1).find((e) => !isSpecial(e) && !seenWithLast(e))
    after.set(series, next ? asCard(next, mark(next)) : null)
  }
  // Shows only opened (nothing watched yet): from their first episode not watched, the one opened
  // last first, as Jellyfin's next up.
  const nextUp: BaseItemDto[] = []
  const opened = new Map<string, string>()
  for (const i of playable) {
    const at = mark(i)?.LastPlayedDate
    if (i.Type !== 'Episode' || !at || !i.SeriesId || lastOf.has(i.SeriesId)) continue
    if (at > (opened.get(i.SeriesId) ?? '')) opened.set(i.SeriesId, at)
  }
  for (const [series] of [...opened].sort((a, b) => b[1].localeCompare(a[1]))) {
    const first = showParts(series)
      .episodes.filter(there)
      .sort(byIndex)
      .find((e) => !isSpecial(e) && !mark(e)?.Played)
    if (first) nextUp.push(asCard(first, mark(first)))
  }
  const hidden = (await profilePrefsOf(user))?.hidden ?? new Map<string, string>()
  return continueRow({ resume, nextUp, after, lastOf, hidden })
}

/**
 * This viewer's row, once what they just did is in; undefined where the server can't say yet (the
 * catalogue or their record not in): Jellyfin's then.
 */
export async function continueOf(who: Viewer): Promise<BaseItemDto[] | undefined> {
  if (!catalogReady()) return undefined
  await settled(who.userId)
  return continueFor(who.userId, await visibleTitles(who))
}

/** GET /zontv/continue: the row (core's continueOptions answers the same); 404 where it can't say. */
export async function serveContinue(req: IncomingMessage, res: ServerResponse): Promise<void> {
  res.setHeader('Cache-Control', 'private, no-store')
  const who = await viewerOf(req)
  if (!who) return void ((res.statusCode = 401), res.end())
  const row = await continueOf(who).catch((err: Error) => void console.error('continue:', err.message))
  if (!row) return void ((res.statusCode = 404), res.end())
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.end(JSON.stringify(row))
}
