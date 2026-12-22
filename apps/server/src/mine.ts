import type { IncomingMessage, ServerResponse } from 'node:http'
import type { BaseItemDto } from '@jellyfin/sdk/lib/generated-client/models'
import { titleOf } from '@zontv/core'
import { viewerOf, type Viewer } from './auth.ts'
import { catalogReady, itemsById } from './catalog.ts'
import { card, visible, withUserData } from './catalogRows.ts'
import { recordOf, settled } from './userData.ts'

/**
 * What's the viewer's own, from ZonTV's watch record and the catalogue: My list (core's
 * favoritesOptions) and the titles they watched (historyOptions). Undefined where the server can't
 * say yet (the catalogue or their record not in): Jellyfin's then.
 */

/** As Jellyfin sorts by SortName: case aside, character by character. */
const bySortName = (a: BaseItemDto, b: BaseItemDto) => {
  const x = (a.SortName ?? a.Name ?? '').toLowerCase()
  const y = (b.SortName ?? b.Name ?? '').toLowerCase()
  return x < y ? -1 : x > y ? 1 : 0
}

/** My list: the films and shows marked, by name, as cards with the viewer's marks. */
export async function favoritesOf(who: Viewer): Promise<BaseItemDto[] | undefined> {
  if (!catalogReady()) return undefined
  await settled(who.userId)
  const record = recordOf(who.userId)
  if (!record) return undefined
  const list = (await visible(who))
    .filter((t) => record.get(t.Id ?? '')?.IsFavorite)
    .sort(bySortName)
    .map((t) => card(t))
  await withUserData(who, [list])
  return list
}

const HISTORY_ITEMS = 300

/** The titles watched (a show for its episodes), the latest first: core's historyOptions. */
export async function historyOf(who: Viewer): Promise<string[] | undefined> {
  if (!catalogReady()) return undefined
  await settled(who.userId)
  const record = recordOf(who.userId)
  if (!record) return undefined
  const shown = new Set((await visible(who)).map((t) => t.Id))
  const watched = [...record]
    .filter(([, mark]) => mark.Played && mark.LastPlayedDate)
    .sort((a, b) => (b[1].LastPlayedDate ?? '').localeCompare(a[1].LastPlayedDate ?? ''))
    .map(([id]) => id)
  const items = itemsById(watched)
  const titles: string[] = []
  let counted = 0
  for (const id of watched) {
    const item = items.get(id)
    if (!item || (item.Type !== 'Movie' && item.Type !== 'Episode') || item.LocationType === 'Virtual') continue
    const title = titleOf(item)
    if (!shown.has(title)) continue
    if (++counted > HISTORY_ITEMS) break
    if (!titles.includes(title)) titles.push(title)
  }
  return titles
}

/** GET /zontv/favorites and /zontv/history; 404 where the server can't say. */
export async function serveMine(req: IncomingMessage, res: ServerResponse, what: 'favorites' | 'history'): Promise<void> {
  res.setHeader('Cache-Control', 'private, no-store')
  const who = await viewerOf(req)
  if (!who) return void ((res.statusCode = 401), res.end())
  const answer = await (what === 'favorites' ? favoritesOf(who) : historyOf(who)).catch((err: Error) => void console.error(`${what}:`, err.message))
  if (!answer) return void ((res.statusCode = 404), res.end())
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.end(JSON.stringify(answer))
}
