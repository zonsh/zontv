import type { MediaStream } from '@jellyfin/sdk/lib/generated-client/models'
import { bcp47 } from './languages'
import type { SubtitleChoice, SubtitleKind, TrackChoice } from './trackChoice'

/** A signs-and-songs track by its name: whole words, so "Design" or "Songbird" aren't one. */
export const SIGNS_AND_SONGS = /\bsigns?\b|\bsongs?\b/i

/** A name that says a track is not the forced one: "German (BD/PGS)(no forced)", "Non-Forced". */
const NOT_FORCED = /\b(?:no|non|not|kein|nicht)[\s-]*(?:forced|erzwungen)/gi

/** A commentary or description track, by its name: worth saying even beside the main one's language. */
export const SPECIAL_AUDIO = /comment|kommentar|descri|beschreib/i

/** The most channels the server streams in: more (7.1) it mixes down to 5.1 while it streams. */
export const STREAM_AUDIO_CHANNELS = 6

/**
 * What a subtitle track is for. Anime releases mostly don't mark their signs-and-songs track
 * forced, so its name tells too: "Signs & Songs", "Forced", against "Full" or nothing.
 */
export function subtitleKind(stream: MediaStream): SubtitleKind {
  // "(no forced)", "non-forced": a release saying its track is the full one.
  const name = `${stream.Title ?? ''} ${stream.DisplayTitle ?? ''}`.replace(NOT_FORCED, ' ')
  if (stream.IsForced || SIGNS_AND_SONGS.test(name) || /forced|erzwungen|liedtext|schilder/i.test(name)) return 'signs'
  if (stream.IsHearingImpaired || /\bsdh\b|\bcc\b|closed caption|hearing|hörgeschädigt/i.test(name)) return 'sdh'
  return 'full'
}

/** A subtitle stream as a choice to remember and to find again in the next episode. */
export function subtitleChoiceOf(s: MediaStream): SubtitleChoice {
  return { language: bcp47(s.Language), forced: !!s.IsForced, kind: subtitleKind(s), title: s.Title ?? undefined }
}

/** A remembered or offered track's kind; older memories only knew forced or not. */
const kindOf = (s: SubtitleChoice): SubtitleKind => s.kind ?? (s.forced ? 'signs' : 'full')

/** The forced subtitles for an audio language, which only translate what isn't spoken in it (-1: none). */
function forcedSubtitle(subtitles: SubtitleChoice[], audioLanguage: string | undefined): number {
  if (!audioLanguage || audioLanguage === 'und') return -1
  return subtitles.findIndex((s) => kindOf(s) === 'signs' && s.language === audioLanguage)
}

/**
 * The subtitles to start with: none where they were last turned off in the show (forced ones
 * too: a viewer who turned off a German dub's signs and songs doesn't want them back with the
 * next episode); the kind last chosen in it (signs and songs stay signs and songs, everything
 * stays everything, even where this episode has the other too), the same release's track where
 * there are two; the server's pick, given; else the forced ones for the audio, so signs and
 * foreign lines show.
 */
export function pickSubtitle(subtitles: SubtitleChoice[], audioLanguage: string, remembered: TrackChoice['subtitle'], server?: number): number {
  if (remembered === 'off') return -1
  if (remembered) {
    const kind = kindOf(remembered)
    const inLanguage = subtitles.flatMap((s, i) => (s.language === remembered.language ? [{ s, i }] : []))
    const sameKind = inLanguage.filter(({ s }) => kindOf(s) === kind)
    const sameRelease = sameKind.find(({ s }) => remembered.title && s.title === remembered.title)
    if (sameRelease) return sameRelease.i
    if (sameKind[0]) return sameKind[0].i
    // Everything said, wanted, and only the other kind of that here: rather than nothing, what's there.
    if (kind !== 'signs') {
      const said = inLanguage.find(({ s }) => kindOf(s) !== 'signs') ?? inLanguage[0]
      if (said) return said.i
    }
    // Signs and songs only, and none in that language: the audio's own forced ones, below.
    if (kind === 'signs') return forcedSubtitle(subtitles, audioLanguage)
  }
  if (!remembered && server !== undefined && server >= 0) return server
  return forcedSubtitle(subtitles, audioLanguage)
}

/**
 * Another track in the same language with no more channels than the server streams in, the most
 * of those (5.1 before stereo), for one with more; not a commentary.
 */
export function streamableAlternative(audio: MediaStream[], track: MediaStream): MediaStream | undefined {
  if ((track.Channels ?? 0) <= STREAM_AUDIO_CHANNELS) return undefined
  return audio
    .filter((s) => s.Language === track.Language && (s.Channels ?? 0) > 2 && (s.Channels ?? 0) <= STREAM_AUDIO_CHANNELS)
    .filter((s) => !SPECIAL_AUDIO.test(`${s.Title ?? ''} ${s.DisplayTitle ?? ''}`))
    .sort((a, b) => (b.Channels ?? 0) - (a.Channels ?? 0))[0]
}

/**
 * The audio track to start with, given the server's pick: the one last chosen in this show where
 * the pick is in another language; and a 7.1 track the server would mix down while it streams,
 * where the same language comes in 5.1 too, swapped for that one, which streams as it is.
 */
export function startingAudio(streams: MediaStream[], serverAudioIndex: number | undefined, remembered: TrackChoice): MediaStream | undefined {
  const audioStreams = streams.filter((s) => s.Type === 'Audio')
  const serverAudio = audioStreams.find((s) => s.Index === serverAudioIndex)
  const rememberedAudio =
    remembered.audio && bcp47(serverAudio?.Language) !== remembered.audio
      ? audioStreams.find((s) => bcp47(s.Language) === remembered.audio)
      : undefined
  const wantedAudio = rememberedAudio ?? serverAudio
  return (wantedAudio && streamableAlternative(audioStreams, wantedAudio)) ?? rememberedAudio
}

/**
 * The subtitles to show after another audio is chosen: that audio's forced ones where none
 * showed, or the last audio's forced ones did (they translated what this one may say itself);
 * whatever else was chosen stays. Subtitles turned off in the show (`off`) stay off, forced
 * ones too.
 */
export function subtitleForAudio(
  subtitles: SubtitleChoice[],
  shown: number,
  fromLanguage: string | undefined,
  toLanguage: string | undefined,
  off: boolean,
): number {
  if (off) return -1
  return shown < 0 || shown === forcedSubtitle(subtitles, fromLanguage) ? forcedSubtitle(subtitles, toLanguage) : shown
}
