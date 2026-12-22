import type { IncomingMessage, ServerResponse } from 'node:http'
import type { BaseItemDto, UserItemDataDto } from '@jellyfin/sdk/lib/generated-client/models'
import { isSpecial, parseServerDate, SEEN_TOGETHER_MS } from '@zontv/core'
import { viewerOf } from './auth.ts'
import { catalogReady, kindOf, showParts, visibleTitles } from './catalog.ts'
import { settled, userDataOf } from './userData.ts'

/**
 * A show's seasons and a season's episodes, from ZonTV's catalogue and its own watch record, in
 * the shape Jellyfin answers them (Shows/{id}/Seasons, Shows/{id}/Episodes as core asks), so the
 * apps keep them under the same keys. 404 where it can't (not a show, not the viewer's to see, the
 * catalogue not in yet): the app asks Jellyfin then, as before.
 */

/** What only the server keeps, never handed out (the file's path above all). */
export function shown({ Path: _p, DateCreated: _d, SortName: _s, ProviderIds: _i, ParentId: _pa, ...item }: BaseItemDto, { ratio = false } = {}): BaseItemDto {
  if (!ratio) delete item.PrimaryImageAspectRatio
  return item
}

/** One picture of each kind, as core's CARD_IMAGE_TYPES asks: blurhashes only for those. */
export function cardPictures(item: BaseItemDto): BaseItemDto {
  const backdrop = item.ParentBackdropImageTags?.slice(0, 1)
  const out: BaseItemDto = { ...item, ParentBackdropImageTags: backdrop }
  if (!item.ParentBackdropImageTags) delete out.ParentBackdropImageTags
  if (item.BackdropImageTags) out.BackdropImageTags = item.BackdropImageTags.slice(0, 1)
  if (item.ImageBlurHashes) {
    const keep = new Set([...Object.values(item.ImageTags ?? {}), ...(out.BackdropImageTags ?? []), ...(backdrop ?? []), item.ParentThumbImageTag, item.ParentLogoImageTag, item.SeriesPrimaryImageTag])
    const hashes: Record<string, Record<string, string>> = {}
    for (const [kind, byTag] of Object.entries(item.ImageBlurHashes as Record<string, Record<string, string>>)) {
      const kept = Object.fromEntries(Object.entries(byTag).filter(([tag]) => keep.has(tag)))
      if (Object.keys(kept).length) hashes[kind] = kept
    }
    out.ImageBlurHashes = hashes
  }
  return out
}

/**
 * A season as Jellyfin lists them without pictures (enableImages: false): it still names the
 * show's poster, with its blurhash, and gives no description.
 */
function asSeason({ ImageTags: _a, BackdropImageTags: _b, ImageBlurHashes, ParentBackdropImageTags: _d, ParentBackdropItemId: _e, ParentLogoItemId: _f, ParentLogoImageTag: _g, ParentThumbItemId: _h, ParentThumbImageTag: _i, Overview: _o, ...item }: BaseItemDto): BaseItemDto {
  const poster = item.SeriesPrimaryImageTag
  const hash = poster ? (ImageBlurHashes as Record<string, Record<string, string>> | undefined)?.Primary?.[poster] : undefined
  return hash ? { ...item, ImageBlurHashes: { Primary: { [poster!]: hash } } } : item
}

export const byIndex = (a: BaseItemDto, b: BaseItemDto) => (a.ParentIndexNumber ?? 0) - (b.ParentIndexNumber ?? 0) || (a.IndexNumber ?? 0) - (b.IndexNumber ?? 0) || (a.SortName ?? '').localeCompare(b.SortName ?? '')

function send(res: ServerResponse, status: number, body?: unknown) {
  res.statusCode = status
  if (body === undefined) return void res.end()
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.setHeader('Cache-Control', 'private, no-store')
  res.end(JSON.stringify(body))
}

async function showFor(req: IncomingMessage, res: ServerResponse, seriesId: string) {
  if (!catalogReady() || kindOf(seriesId)?.type !== 'Series') return void send(res, 404)
  const who = await viewerOf(req)
  if (!who) return void send(res, 401)
  if (!(await visibleTitles(who)).has(seriesId)) return void send(res, 404)
  await settled(who.userId)
  return { who, parts: showParts(seriesId) }
}

/** GET /zontv/shows/{id}/seasons: its seasons, with the viewer's marks and each one's episode count. */
export async function serveSeasons(req: IncomingMessage, res: ServerResponse, seriesId: string) {
  const show = await showFor(req, res, seriesId)
  if (!show) return
  const { who, parts } = show
  const seasons = parts.seasons.sort(byIndex)
  const marks = userDataOf(who.userId, [...seasons, ...parts.episodes].map((i) => i.Id ?? ''))
  if (!marks) return void send(res, 404)
  const out = seasons.map((season) => {
    const episodes = parts.episodes.filter((e) => e.SeasonId === season.Id)
    const unplayed = episodes.filter((e) => !marks.get(e.Id ?? '')?.Played).length
    const own = marks.get(season.Id ?? '')!
    return { ...asSeason(shown(season, { ratio: true })), ChildCount: episodes.length, UserData: { ...own, UnplayedItemCount: unplayed, Played: episodes.length > 0 && unplayed === 0 } }
  })
  send(res, 200, out)
}

/** GET /zontv/shows/{id}/episodes?seasonId=: one season's episodes, with descriptions and a card's pictures. */
export async function serveEpisodes(req: IncomingMessage, res: ServerResponse, seriesId: string) {
  const seasonId = new URL(req.url ?? '/', 'http://x').searchParams.get('seasonId')
  const show = await showFor(req, res, seriesId)
  if (!show) return
  const { who, parts } = show
  const episodes = parts.episodes.filter((e) => !seasonId || e.SeasonId === seasonId).sort(byIndex)
  const marks = userDataOf(who.userId, episodes.map((e) => e.Id ?? ''))
  if (!marks) return void send(res, 404)
  send(
    res,
    200,
    episodes.map((e) => ({ ...cardPictures(shown(e)), UserData: marks.get(e.Id ?? '') })),
  )
}

/**
 * GET /zontv/shows/{id}/next: the episode the show goes on with, as core's seriesNextUp picks it
 * (one in progress, if played since the last watched; else the next regular one after the last
 * watched, past those watched with it), with a card's fields and pictures; null for none.
 */
export async function serveNextUp(req: IncomingMessage, res: ServerResponse, seriesId: string) {
  const show = await showFor(req, res, seriesId)
  if (!show) return
  const { who, parts } = show
  const episodes = parts.episodes.sort(byIndex)
  const marks = userDataOf(who.userId, episodes.map((e) => e.Id ?? ''))
  if (!marks) return void send(res, 404)
  const mark = (e: BaseItemDto) => marks.get(e.Id ?? '')!
  const next = nextUpOf(episodes, mark)
  send(res, 200, next ? { ...cardPictures(shown(next, { ratio: true })), UserData: mark(next) } : null)
}

/** Core's seriesNextUp rule over a show's episodes in order, with the viewer's marks. */
export function nextUpOf(episodes: BaseItemDto[], mark: (e: BaseItemDto) => UserItemDataDto): BaseItemDto | undefined {
  const when = (e: BaseItemDto | undefined) => (e && mark(e).LastPlayedDate) || ''
  const newest = (list: BaseItemDto[]) => list.reduce<BaseItemDto | undefined>((a, e) => (!a || when(e) > when(a) ? e : a), undefined)
  const inProgress = newest(episodes.filter((e) => (mark(e).PlaybackPositionTicks ?? 0) > 0 && !mark(e).Played))
  const last = newest(episodes.filter((e) => mark(e).Played && mark(e).LastPlayedDate))
  if (inProgress && when(inProgress) >= when(last)) return inProgress
  if (!last) return inProgress
  const lastAt = parseServerDate(when(last))
  const seenWithLast = (e: BaseItemDto) => !!mark(e).Played && lastAt - parseServerDate(when(e)) < SEEN_TOGETHER_MS
  return episodes.slice(episodes.indexOf(last) + 1).find((e) => !isSpecial(e) && !seenWithLast(e)) ?? inProgress
}

/** GET /zontv/shows/{id}/first: where the show's Play starts with nothing next up (core's firstEpisode); null for none. */
export async function serveFirstEpisode(req: IncomingMessage, res: ServerResponse, seriesId: string) {
  const show = await showFor(req, res, seriesId)
  if (!show) return
  const episodes = show.parts.episodes.sort(byIndex)
  const first = episodes.find((e) => !isSpecial(e)) ?? episodes[0]
  send(res, 200, first ? asEpisodeRef(shown(first)) : null)
}

/** An episode as firstEpisode asks it: no pictures, no viewer's marks. */
function asEpisodeRef({ ImageTags: _a, BackdropImageTags: _b, ImageBlurHashes: _c, ParentBackdropImageTags: _d, ParentBackdropItemId: _e, ParentLogoItemId: _f, ParentLogoImageTag: _g, ParentThumbItemId: _h, ParentThumbImageTag: _i, SeriesPrimaryImageTag: _j, Overview: _o, UserData: _u, ...item }: BaseItemDto): BaseItemDto {
  return item
}
