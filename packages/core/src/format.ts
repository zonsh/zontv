import type { BaseItemDto } from '@jellyfin/sdk/lib/generated-client/models'
import type { DurationWords, EpisodeWords, FactWords, NumberWords, PlayWords } from './words'

/** Jellyfin counts time in ticks of 100 ns. */
export const TICKS_PER_SECOND = 10_000_000
export const TICKS_PER_MS = 10_000

/**
 * A date from the server, in epoch milliseconds (NaN for none). Jellyfin writes seven decimals of
 * a second ("2026-11-30T20:00:00.1234567Z"), which not every engine reads: cut to milliseconds.
 */
export function parseServerDate(iso: string | null | undefined): number {
  return iso ? Date.parse(iso.replace(/(\.\d{3})\d+/, '$1')) : NaN
}

/** "182 min." / "182 Min.", from Jellyfin's ticks: minutes only, never hours. */
export function runtime(ticks: number | null | undefined, t: DurationWords): string | undefined {
  if (!ticks) return undefined
  return t.title.runtime(Math.round(ticks / TICKS_PER_SECOND / 60))
}

/** Whole minutes still to watch, rounded down to a minute that is really left; none under one. */
export function minutesLeft(item: BaseItemDto): number | undefined {
  const position = item.UserData?.PlaybackPositionTicks
  if (!position || !item.RunTimeTicks) return undefined
  const minutes = Math.floor((item.RunTimeTicks - position) / TICKS_PER_SECOND / 60)
  return minutes >= 1 ? minutes : undefined
}

/** "12 min. left" for something in progress. */
export function timeLeft(item: BaseItemDto, t: DurationWords): string | undefined {
  const minutes = minutesLeft(item)
  return minutes === undefined ? undefined : t.title.minutesLeft(minutes)
}

export function progressPercent(item: BaseItemDto): number | undefined {
  const pos = item.UserData?.PlaybackPositionTicks
  if (!pos || !item.RunTimeTicks) return undefined
  return Math.min(100, (pos / item.RunTimeTicks) * 100)
}

/** The show's name for an episode, the item's own name otherwise. */
export function displayTitle(item: BaseItemDto): string {
  if (item.Type === 'Episode') return item.SeriesName ?? item.Name ?? ''
  return item.Name ?? ''
}

/**
 * "S1:E3" ("S1:F3" in German) for an episode with both numbers; a special (season 0) by its own
 * number, "Special 2", since "Season 0" means nothing to a viewer.
 */
export function episodeCode(item: Pick<BaseItemDto, 'ParentIndexNumber' | 'IndexNumber'>, t: EpisodeWords): string | undefined {
  const s = item.ParentIndexNumber
  const e = item.IndexNumber
  if (s == null || e == null) return undefined
  return s === 0 ? t.title.specialCode(e) : t.title.episodeCode(s, e)
}

/**
 * The Play button's words for what it starts: Resume where it was left part-way, Play otherwise,
 * and with an episode's `code` the episode too ("S2:E5 fortsetzen", for a show's next episode).
 */
export function playLabel(target: Pick<BaseItemDto, 'UserData'> | null | undefined, t: PlayWords, { code }: { code?: string } = {}): string {
  const resumes = !!target?.UserData?.PlaybackPositionTicks
  if (code) return resumes ? t.title.resumeEpisode(code) : t.title.playEpisode(code)
  return resumes ? t.title.resume : t.title.play
}

/** Hebrew, Arabic, Syriac, Thaana, N'Ko and the rest written right to left, presentation forms included. */
const RIGHT_TO_LEFT = /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufefc]/

/**
 * A name from the server, to join with other words: a right-to-left one (Arabic, Hebrew) is set
 * apart in Unicode isolates (FSI … PDI), so its own trailing "!" or "2" stays on its side and the
 * " · " beside it isn't drawn into it. In a browser and on the phone alike, where a `<bdi>` isn't
 * to be had: the string carries it. Any other name is left as it is.
 */
export function isolated(name: string): string {
  return RIGHT_TO_LEFT.test(name) ? `\u2068${name}\u2069` : name
}

/** "S1:E3 · Title" for episodes, the name isolated where it's right to left; nothing for anything else. */
export function episodeLabel(item: BaseItemDto, t: EpisodeWords): string | undefined {
  if (item.Type !== 'Episode') return undefined
  return [episodeCode(item, t), item.Name && isolated(item.Name)].filter(Boolean).join(' · ')
}

/** A card's line under the title: the episode's code and name, else the year. */
export function cardLine(item: BaseItemDto, t: EpisodeWords): string | undefined {
  return episodeLabel(item, t) ?? item.ProductionYear?.toString()
}

/**
 * A season's name in the interface language where the server's is only its number ("Season 3"
 * from English metadata reads "Staffel 3"); a name of its own ("The Final Season") stays.
 */
export function seasonName(season: Pick<BaseItemDto, 'Name' | 'IndexNumber'>, t: EpisodeWords): string {
  const name = season.Name ?? ''
  if (season.IndexNumber == null) return name
  if (season.IndexNumber === 0) return /^(specials?|extras?|besonderheiten)$/i.test(name) || !name ? t.title.specials : name
  return /^(season|staffel|saison|temporada)\s*\d+$/i.test(name) || !name ? t.title.seasonNumber(season.IndexNumber) : name
}

/** 24 Mbit/s, 8.4 Mbit/s (8,4 in German): a decimal only where it says something. */
export function bitrate(bitsPerSecond: number, t: NumberWords): string {
  const megabits = bitsPerSecond / 1_000_000
  const digits = megabits < 10 ? 1 : 0
  return t.player.bitrate(new Intl.NumberFormat(t.locale, { maximumFractionDigits: digits }).format(megabits))
}

/** A community rating: 6.6 (6,6 in German). */
function rating(value: number, t: { locale: string }): string {
  return new Intl.NumberFormat(t.locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(value)
}

export type Fsk = 0 | 6 | 12 | 16 | 18

/** The nearest FSK age for a US rating, for titles with no German one. */
const FROM_US: Record<string, Fsk> = {
  G: 0, 'TV-Y': 0, 'TV-G': 0,
  PG: 6, 'TV-Y7': 6, 'TV-Y7-FV': 6, 'TV-PG': 6,
  'PG-13': 12, 'TV-14': 12,
  R: 16, 'TV-MA': 16,
  'NC-17': 18,
}

/** The FSK age of an official rating: German ones as they are ("FSK-12", "DE-12", "12+"), US ones by the nearest age. */
export function fsk(official: string | null | undefined): Fsk | undefined {
  if (!official) return undefined
  const german = /^(?:(?:FSK|DE)[\s-]?)?(0|6|12|16|18)\+?$/i.exec(official.trim())
  if (german) return Number(german[1]) as Fsk
  return FROM_US[official.trim().toUpperCase()]
}

/** The facts under a title, each where it has one: the same on the web and on the phone. */
export interface TitleFacts {
  year?: string
  /** The FSK age, where the rating is one or has a near one. */
  fsk?: Fsk
  /** The rating as the server has it, where it has no FSK age. */
  officialRating?: string
  /** A show's seasons, or a film's or episode's runtime. */
  length?: string
  /** The community rating, as a number in the viewer's language. */
  score?: string
}

/** Year, age rating, seasons or runtime, and the community rating, for a title's facts line. */
export function titleFacts(item: BaseItemDto, t: DurationWords & FactWords): TitleFacts {
  const age = fsk(item.OfficialRating)
  return {
    year: item.ProductionYear?.toString(),
    fsk: age,
    officialRating: age == null ? (item.OfficialRating ?? undefined) : undefined,
    length: item.Type === 'Series' ? (item.ChildCount ? t.title.seasons(item.ChildCount) : undefined) : runtime(item.RunTimeTicks, t),
    score: item.CommunityRating != null ? rating(item.CommunityRating, t) : undefined,
  }
}

/** "1:02:03", "4:05": a player's clock. */
export function clock(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000))
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  const two = (n: number) => String(n).padStart(2, '0')
  return h ? `${h}:${two(m)}:${two(s)}` : `${m}:${two(s)}`
}
