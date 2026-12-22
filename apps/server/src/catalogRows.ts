import type { BaseItemDto } from '@jellyfin/sdk/lib/generated-client/models'
import { canonicalGenre, type Genre } from '@zontv/core'
import type { Viewer } from './auth.ts'
import { titles, visibleTitles } from './catalog.ts'
import { config } from './config.ts'
import { settled, userDataOf } from './userData.ts'

/**
 * Home's rows from ZonTV's catalogue, the same as core's queries give from Jellyfin (featured,
 * genres, genre rows, Top 10, titles by id), so the apps keep them under the same keys. What's
 * the viewer's own on each card (watched, how far) is Jellyfin's: withUserData asks it once for all.
 */

/** A card's share of a title, as core's CARD_LIST asks Jellyfin for it: one picture of each kind. */
export function card({ People: _p, Studios: _s, Tags: _t, OriginalTitle: _o, Path: _path, ...item }: BaseItemDto, keep: { taglines?: boolean; providers?: boolean } = {}): BaseItemDto {
  const out: BaseItemDto = { ...item, BackdropImageTags: item.BackdropImageTags?.slice(0, 1) }
  if (!keep.taglines) delete out.Taglines
  if (!keep.providers) delete out.ProviderIds
  return out
}

function shuffled<T>(list: T[]): T[] {
  const out = [...list]
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[out[i], out[j]] = [out[j]!, out[i]!]
  }
  return out
}

export async function visible(who: Viewer): Promise<BaseItemDto[]> {
  const ids = await visibleTitles(who)
  return titles().filter((item) => ids.has(item.Id ?? ''))
}

/** featuredOptions: six at random with a backdrop and a description, their taglines too. */
export const featured = (all: BaseItemDto[]) =>
  shuffled(all.filter((i) => i.BackdropImageTags?.length && i.Overview))
    .slice(0, 6)
    .map((i) => card(i, { taglines: true }))

/** genresOptions: every genre with how many films and shows have it, by name. */
export function genres(all: BaseItemDto[]): Genre[] {
  const byName = new Map<string, Genre>()
  for (const item of all) {
    for (const raw of new Set(item.Genres ?? [])) {
      const name = canonicalGenre(raw)
      const g = byName.get(name) ?? { name, variants: [], movies: 0, shows: 0 }
      if (!g.variants.includes(raw)) g.variants.push(raw)
      if (item.Type === 'Series') g.shows++
      else g.movies++
      byName.set(name, g)
    }
  }
  return [...byName.values()].sort((a, b) => a.name.localeCompare(b.name))
}

/** genreRowOptions: twenty of one genre (any of its names), at random. */
export const genreRow = (all: BaseItemDto[], variants: string[]) =>
  shuffled(all.filter((i) => i.Genres?.some((g) => variants.includes(g))))
    .slice(0, 20)
    .map((i) => card(i))

/** topRatedOptions: the ten best rated, a title in two libraries once. */
export function topRated(all: BaseItemDto[], type: 'movie' | 'series'): BaseItemDto[] {
  const seen = new Set<string>()
  return all
    .filter((i) => i.Type === (type === 'movie' ? 'Movie' : 'Series'))
    .sort((a, b) => (b.CommunityRating ?? -1) - (a.CommunityRating ?? -1) || (a.SortName ?? '').localeCompare(b.SortName ?? ''))
    .slice(0, 20)
    .filter((item) => {
      const id = item.ProviderIds?.Tmdb ?? `${item.Name}|${item.ProductionYear}`
      if (seen.has(id)) return false
      seen.add(id)
      return true
    })
    .slice(0, 10)
    .map((i) => card(i, { providers: true }))
}

/** titlesOptions: these, in this order, of those the viewer may see. */
export function byIds(all: BaseItemDto[], ids: string[], keep: { providers?: boolean } = {}): BaseItemDto[] {
  const found = new Map(all.map((i) => [i.Id, i]))
  return ids.flatMap((id) => {
    const item = found.get(id)
    return item ? [card(item, keep)] : []
  })
}

const SIMILAR = 16

/**
 * Titles like one (core's similarOptions answers this from Jellyfin's guess): TMDB's
 * recommendations first (what people who liked it liked: `picks`, the discovery file's), then, to
 * fill up, those of the same kind sharing the most genres with it, the better rated first.
 */
export function similar(all: BaseItemDto[], id: string, picks: string[]): BaseItemDto[] {
  const self = all.find((i) => i.Id === id)
  if (!self) return []
  // One of each title: Jellyfin keeps a few twice (a show split in two, a film in two libraries).
  const same = (i: BaseItemDto) => i.ProviderIds?.Tmdb ?? `${i.Name}|${i.ProductionYear}`
  const seen = new Set([same(self)])
  const once = (i: BaseItemDto) => !seen.has(same(i)) && !!seen.add(same(i))
  const out = byIds(all, picks.filter((p) => p !== id), { providers: true }).filter(once).slice(0, SIMILAR)
  // The fill keeps to the same kind of picture: animation with animation, live action with live action.
  const genres = new Set(self.Genres ?? [])
  const drawn = (i: BaseItemDto) => !!i.Genres?.some((g) => g === 'Animation' || g === 'Anime')
  const shared = (i: BaseItemDto) => (i.Genres ?? []).filter((g) => genres.has(g)).length
  const more = all
    .filter((i) => i.Type === self.Type && i.Id !== id && drawn(i) === drawn(self) && shared(i) > 0)
    .sort((a, b) => shared(b) - shared(a) || (b.CommunityRating ?? 0) - (a.CommunityRating ?? 0))
    .filter(once)
  for (const i of out) delete i.ProviderIds
  return [...out, ...more.slice(0, SIMILAR - out.length).map((i) => card(i))]
}

const BATCH = 120

/**
 * Each card's watched mark and progress, the viewer's own, from Jellyfin in one ask; and its
 * pictures' stamps as they are now. Jellyfin answers a list by id from what it holds in memory,
 * which knows of artwork replaced on disk before its database does, where the
 * catalogue reads them from: without this a card could keep an old poster until Jellyfin
 * catches up.
 */
export async function withUserData(who: Viewer, lists: BaseItemDto[][], signal?: AbortSignal): Promise<void> {
  const ids = [...new Set(lists.flat().map((i) => i.Id).filter((id): id is string => !!id))]
  if (!ids.length) return
  // ZonTV's own record where it has this profile's (pictures are kept fresh by the catalogue).
  await settled(who.userId)
  const own = userDataOf(who.userId, ids)
  if (own) {
    for (const list of lists) for (const item of list) item.UserData = own.get(item.Id ?? '')
    return
  }
  // A few at a time: an address of every id would be too long for the server.
  const batches = Array.from({ length: Math.ceil(ids.length / BATCH) }, (_, i) => ids.slice(i * BATCH, (i + 1) * BATCH))
  const answers = await Promise.all(
    batches.map(async (batch) => {
      const res = await fetch(new URL(`/Items?userId=${who.userId}&Ids=${batch.join(',')}&EnableImageTypes=Primary,Backdrop,Thumb,Logo&ImageTypeLimit=1&Fields=PrimaryImageAspectRatio&EnableTotalRecordCount=false`, config.jellyfin), {
        headers: { Authorization: who.api.authorizationHeader },
        signal,
      })
      if (!res.ok) throw new Error(`Jellyfin user data: ${res.status}`)
      return ((await res.json()) as { Items?: BaseItemDto[] }).Items ?? []
    }),
  )
  const byId = new Map(answers.flat().map((i) => [i.Id, i]))
  for (const list of lists)
    for (const item of list) {
      const now = byId.get(item.Id)
      item.UserData = now?.UserData
      if (!now) continue
      item.ImageTags = now.ImageTags
      item.BackdropImageTags = now.BackdropImageTags
      item.PrimaryImageAspectRatio = now.PrimaryImageAspectRatio
    }
}
