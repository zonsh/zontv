import type { Api } from '@jellyfin/sdk'
import { ItemFields, type BaseItemDto } from '@jellyfin/sdk/lib/generated-client/models'
import { getLibraryApi } from '@jellyfin/sdk/lib/utils/api/library-api'
import { getShowApi } from '@jellyfin/sdk/lib/utils/api/show-api'
import { CARD_IMAGE_TYPES } from './artwork'
import { runtime, seasonName } from './format'
import { idOf } from './ids'
import type { EpisodeEntry, SeasonEntry } from './shapes'
import type { DurationWords, EpisodeWords } from './words'

/** Who asks: every core function that talks to the server takes these, not a client's global session. */
export interface Viewer {
  api: Api
  userId: string
}

/** A special: an episode of season 0. One whose season the server doesn't know counts as regular. */
export const isSpecial = (episode: Pick<BaseItemDto, 'ParentIndexNumber'>) => episode.ParentIndexNumber === 0

/**
 * Of a show's episodes in the server's order, starting at `episode` (as `startItemId` lists
 * them), the ones after it of its own kind: from a regular episode the regular ones, from a
 * special the specials. Specials the server lists among the episodes don't play by themselves
 * after one, and a special leads on to the next special, not back into the seasons.
 */
export function laterOfItsKind<T extends Pick<BaseItemDto, 'Id' | 'ParentIndexNumber'>>(episode: Pick<BaseItemDto, 'Id' | 'ParentIndexNumber'>, inOrder: T[]): T[] {
  const special = isSpecial(episode)
  return inOrder.filter((e) => e.Id !== episode.Id && isSpecial(e) === special)
}

/** Asked for beyond the episodes wanted: room to pass a few specials in between. */
const SPECIALS_BETWEEN = 7

/** Fields too big to ask for the episodes episodesAfter passes over: every stream of every file. */
const HEAVY_FIELDS: readonly ItemFields[] = [ItemFields.MediaSources, ItemFields.MediaStreams]

/**
 * Up to `count` episodes after this one, of its kind in the server's order (laterOfItsKind), and
 * only those there are files for: what plays on from here, for the player's next and a glance at
 * what comes. Each with only the pictures its card shows (a still, or the show's thumb or
 * backdrop), as Continue watching's. None for a film or an episode of no known show.
 *
 * With a file's streams among `fields` (HEAVY_FIELDS), the list the episodes are picked from
 * comes without them, and only the ones picked are asked again with them: the player wants the
 * next episode's MediaSources, every audio and subtitle track and, for anime, every embedded
 * font, and the list holds up to SPECIALS_BETWEEN more episodes than are kept. Small fields (an
 * overview, an aspect ratio) come with the list in one request: a second one in turn costs more
 * than the few extra episodes' worth of them.
 */
export async function episodesAfter(
  { api, userId }: Viewer,
  episode: BaseItemDto,
  { count = 1, signal, fields }: { count?: number; signal?: AbortSignal; fields?: ItemFields[] } = {},
): Promise<BaseItemDto[]> {
  if (!episode.SeriesId) return []
  const lean = !!fields?.some((f) => HEAVY_FIELDS.includes(f))
  const { data } = await getShowApi(api).getEpisodes(
    {
      seriesId: episode.SeriesId,
      userId,
      startItemId: idOf(episode),
      limit: count + SPECIALS_BETWEEN,
      isMissing: false,
      // Only to pick from when the picked are asked again: no pictures, no progress.
      ...(lean ? { enableImages: false, enableUserData: false } : { fields, ...CARD_IMAGE_TYPES }),
    },
    { signal },
  )
  const picked = laterOfItsKind(episode, data.Items ?? []).slice(0, count)
  if (!lean || !picked.length) return picked
  const ids = picked.map(idOf)
  const full = (await getLibraryApi(api).getItems({ userId, ids, fields, ...CARD_IMAGE_TYPES }, { signal })).data.Items ?? []
  // In the show's order, whatever order the server answers in; one gone meanwhile is left out.
  return ids.flatMap((id) => full.filter((e) => e.Id === id))
}

/**
 * The episode after this one, for the player's up-next and its autoplay: the next of its kind in
 * the server's order (episodesAfter), null for the last one. Unlike Continue watching's
 * episodeAfter, nothing is passed over for having been seen: this one plays on from here.
 */
export async function nextInOrder(viewer: Viewer, episode: BaseItemDto, options: { signal?: AbortSignal; fields?: ItemFields[] } = {}): Promise<BaseItemDto | null> {
  return (await episodesAfter(viewer, episode, options))[0] ?? null
}

/** Enough of a show's episodes to get past its specials, which the server lists first. */
const FIRST_LIMIT = 400

/**
 * Where a show's Play starts when nothing is next up, on every client: its first regular episode
 * (firstRegular), whichever season is open. Only to find it: no pictures, no progress, and none
 * the server has no file for. Undefined for a show with no episodes.
 */
export async function firstEpisode({ api, userId }: Viewer, seriesId: string, { signal }: { signal?: AbortSignal } = {}): Promise<BaseItemDto | undefined> {
  const { data } = await getShowApi(api).getEpisodes(
    { seriesId, userId, limit: FIRST_LIMIT, isMissing: false, enableImages: false, enableUserData: false },
    { signal },
  )
  return firstRegular(data.Items ?? [])
}

/**
 * The first regular episode of a show's list (the server lists the specials first), else the
 * first: where firstEpisode starts.
 */
export function firstRegular<T extends Pick<BaseItemDto, 'ParentIndexNumber'>>(episodes: T[] | undefined): T | undefined {
  return episodes?.find((e) => !isSpecial(e)) ?? episodes?.[0]
}

/** Specials (season 0) come first from the server; people look for them after the seasons. */
export function orderSeasons<T extends Pick<BaseItemDto, 'IndexNumber'>>(seasons: T[]): T[] {
  return [...seasons.filter((s) => s.IndexNumber !== 0), ...seasons.filter((s) => s.IndexNumber === 0)]
}

/**
 * A show's seasons, specials last, with how many episodes each has. No pictures: both clients
 * list seasons by name only, and each would otherwise come with all of its own and its show's
 * backdrops, and a blurhash for each, on every show page and in the player's episode list.
 */
export async function fetchSeasons({ api, userId }: Viewer, seriesId: string, signal?: AbortSignal): Promise<BaseItemDto[]> {
  const { data } = await getShowApi(api).getSeasons({ seriesId, userId, fields: [ItemFields.ChildCount], enableImages: false }, { signal })
  return orderSeasons(data.Items ?? [])
}

/**
 * One season's episodes: a long anime has hundreds across its seasons, and one season is a
 * twentieth of that. `lean` is for a list that shows only each episode's number, name, length and
 * progress (the app's): no pictures and no descriptions, which are most of the answer, and on a
 * phone all of it is parsed on the JS thread. `images: 'card'` keeps the descriptions but asks
 * only a card's pictures, one of each (CARD_IMAGE_TYPES): otherwise every episode comes with all
 * of its show's backdrops, and a blurhash for each, again and again down a long season.
 */
export async function fetchEpisodes(
  { api, userId }: Viewer,
  seriesId: string,
  seasonId: string,
  { signal, lean = false, images }: { signal?: AbortSignal; lean?: boolean; images?: 'card' } = {},
): Promise<BaseItemDto[]> {
  const { data } = await getShowApi(api).getEpisodes(
    {
      seriesId,
      seasonId,
      userId,
      ...(lean ? { enableImages: false } : { fields: [ItemFields.Overview], ...(images === 'card' && CARD_IMAGE_TYPES) }),
    },
    { signal },
  )
  return data.Items ?? []
}

/**
 * The season a show opens on: where the next episode to watch is, else the first regular season
 * not yet finished, else the first. Specials only when there is nothing else.
 */
export function defaultSeason(seasons: BaseItemDto[] | undefined, nextUp: BaseItemDto | null | undefined): string | undefined {
  if (!seasons?.length) return undefined
  if (nextUp?.SeasonId && seasons.some((s) => s.Id === nextUp.SeasonId)) return nextUp.SeasonId
  const regular = seasons.filter((s) => s.IndexNumber !== 0)
  return (regular.find((s) => !s.UserData?.Played) ?? regular[0] ?? seasons[0])?.Id ?? undefined
}

/** The one regular season of a show that has only one (most anime): Next Up can't point anywhere else. */
export function onlySeason(seasons: BaseItemDto[] | undefined): string | undefined {
  const regular = seasons?.filter((s) => s.IndexNumber !== 0)
  return regular?.length === 1 ? (regular[0]?.Id ?? undefined) : undefined
}

/**
 * The season a show page shows: the one chosen (from the page's address, or a tap) while the show
 * still has it, else its only regular season at once, else, once Next Up has answered, the
 * default. Undefined while that's still unknown, so the page doesn't open one season and jump.
 */
export function shownSeason(
  seasons: BaseItemDto[] | undefined,
  chosen: string | undefined,
  nextUp: { pending: boolean; data?: BaseItemDto | null },
): string | undefined {
  if (chosen && (!seasons || seasons.some((s) => s.Id === chosen))) return chosen
  return onlySeason(seasons) ?? (nextUp.pending ? undefined : defaultSeason(seasons, nextUp.data))
}

/** An episode as a list row. `image` gives its still at the size the client shows. */
export function episodeEntry(e: BaseItemDto, t: DurationWords, image?: (e: BaseItemDto) => string | undefined): EpisodeEntry {
  const played = !!e.UserData?.Played
  return {
    id: idOf(e),
    number: e.IndexNumber ?? undefined,
    title: e.Name ?? '',
    description: e.Overview ?? undefined,
    image: image?.(e),
    duration: runtime(e.RunTimeTicks, t),
    progress: played ? 1 : (e.UserData?.PlayedPercentage ?? 0) / 100,
    played,
  }
}

/** A show's seasons as a list, each with its episodes where they have been loaded (by season id). */
export function seasonEntries(
  seasons: BaseItemDto[],
  episodes: Map<string, BaseItemDto[] | undefined>,
  t: EpisodeWords & DurationWords,
  image?: (e: BaseItemDto) => string | undefined,
): SeasonEntry[] {
  return seasons.map((s) => ({
    id: idOf(s),
    label: seasonName(s, t),
    count: s.ChildCount ?? undefined,
    episodes: episodes.get(idOf(s))?.map((e) => episodeEntry(e, t, image)),
  }))
}
