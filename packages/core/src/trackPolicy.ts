import type { MediaStream } from '@jellyfin/sdk/lib/generated-client/models'
import { streamIndex } from './ids'
import { bcp47 } from './languages'
import type { TrackOption } from './shapes'
import type { SubtitleChoice, TrackChoice } from './trackChoice'
import { audioAlways, audioDetail, labels, streamLanguage, subtitleAlways, subtitleDetail, type TrackWords } from './trackLabels'
import { pickSubtitle, startingAudio, subtitleChoiceOf, subtitleForAudio } from './tracks'

/**
 * The tracks a title starts with, and what changes with the audio: the rules both clients follow,
 * built from the parts in tracks.ts. A client only says what the server picked and what the
 * player offers.
 */

export interface StartingTracksInput {
  /** All the source's streams. */
  streams: MediaStream[]
  /** The subtitle streams the player offers, in its order. */
  subtitles: MediaStream[]
  /** The audio stream the server picked to play. */
  serverAudioIndex?: number | null
  /**
   * The server's own default audio for the title, where the client asked it for another (the
   * web asks for the remembered one up front); else the one it picked.
   */
  serverDefaultAudioIndex?: number | null
  /** The subtitle stream the server picked (none: -1 or nothing). */
  serverSubtitleIndex?: number | null
  /** What was last chosen in the show. */
  remembered: TrackChoice
}

export interface StartingTracks {
  /** The audio stream to start with. */
  audioIndex: number | undefined
  /** Another audio than the server's pick, where it is one: the client asks the server for it. */
  swap: MediaStream | undefined
  /** The subtitle to start with, by its place in `subtitles` (-1: off). */
  subtitle: number
}

/**
 * The audio and subtitles to start with: the show's remembered language over the server's pick,
 * a 7.1 track swapped for the same language's 5.1, and the subtitles last chosen, else the
 * server's pick, else the audio's forced ones. The server picks subtitles for the audio it
 * picked; started in another language, its pick doesn't count.
 */
export function startingTracks({ streams, subtitles, serverAudioIndex, serverDefaultAudioIndex, serverSubtitleIndex, remembered }: StartingTracksInput): StartingTracks {
  const audio = streams.filter((s) => s.Type === 'Audio')
  const swap = startingAudio(streams, serverAudioIndex ?? undefined, remembered)
  const audioIndex = swap?.Index ?? serverAudioIndex ?? undefined
  const audioLanguage = bcp47(audio.find((s) => s.Index === audioIndex)?.Language)
  const serverDefault = audio.find((s) => s.Index === (serverDefaultAudioIndex ?? serverAudioIndex))
  const otherLanguage = !!swap && !!serverDefault && bcp47(swap.Language) !== bcp47(serverDefault.Language)
  const serverSubtitle = subtitles.findIndex((s) => s.Index === serverSubtitleIndex)
  const subtitle = pickSubtitle(subtitles.map(subtitleChoiceOf), audioLanguage, remembered.subtitle, otherLanguage ? undefined : serverSubtitle)
  return { audioIndex, swap, subtitle }
}

export interface AudioChange {
  /** What each subtitle the player offers is, in its order. */
  subtitles: SubtitleChoice[]
  /** The subtitle showing, by its place (-1: off). */
  shown: number
  /** The audio languages, BCP 47: the one playing and the one chosen. */
  from: string | undefined
  to: string | undefined
  /** What was last chosen in the show. */
  remembered: TrackChoice | undefined
}

/**
 * After another audio is chosen: its forced subtitles where none or the last audio's forced
 * ones showed (subtitles turned off in the show stay off); and what to remember for the show's
 * next episodes, the subtitles that came along included.
 */
export function afterAudioChange({ subtitles, shown, from, to, remembered }: AudioChange): { subtitle: number; remember: TrackChoice } {
  const off = shown < 0 && remembered?.subtitle === 'off'
  const subtitle = subtitleForAudio(subtitles, shown, from, to, off)
  const remember: TrackChoice = { audio: to, ...(subtitle !== shown && { subtitle: subtitle < 0 ? ('off' as const) : subtitles[subtitle] }) }
  return { subtitle, remember }
}

/** Rank in a menu: the languages the viewer reads first, then the audio's, then the rest. */
function rank(language: string, first: string[], then: string | undefined): number {
  const base = (tag: string) => tag.split('-')[0]
  if (first.some((l) => base(l) === base(language))) return 0
  if (then && base(then) === base(language)) return 1
  return 2
}

/** Each option's place in the menu, by rank and then the file's order. */
function ordered(options: Omit<TrackOption, 'order'>[], rankOf: (o: Omit<TrackOption, 'order'>) => number): TrackOption[] {
  const sorted = options.map((o, i) => ({ o, i, r: rankOf(o) })).sort((a, b) => a.r - b.r || a.i - b.i)
  const order = new Map(sorted.map(({ i }, place) => [i, place]))
  return options.map((o, i) => ({ ...o, order: order.get(i)! }))
}

/** The audio menu: core's labels, in the file's order. */
export function audioOptions(audio: MediaStream[], t: TrackWords): TrackOption[] {
  const names = labels(audio, audioDetail(t), t, audioAlways(t))
  return audio.map((s, order) => ({
    id: streamIndex(s),
    label: names.get(streamIndex(s)) ?? '',
    order,
    language: streamLanguage(s),
  }))
}

/**
 * The subtitle menu: core's labels, the viewer's own language and the one last chosen in the show
 * first, then the audio's (its forced ones), then the rest in the file's order.
 */
export function subtitleOptions(subtitles: MediaStream[], t: TrackWords, { audioLanguage, remembered }: { audioLanguage?: string; remembered?: TrackChoice } = {}): TrackOption[] {
  const names = labels(subtitles, subtitleDetail(t), t, subtitleAlways(t))
  const chosen = remembered?.subtitle && remembered.subtitle !== 'off' ? remembered.subtitle.language : undefined
  const first = [t.locale, ...(chosen ? [chosen] : [])]
  return ordered(
    subtitles.map((s) => ({
      id: streamIndex(s),
      label: names.get(streamIndex(s)) ?? '',
      language: streamLanguage(s),
    })),
    (o) => rank(o.language, first, audioLanguage),
  )
}
