import type { Messages } from '../i18n'

// The formatting both clients share lives in core; these are its names here.
export { TICKS_PER_SECOND, bitrate, cardLine, clock, displayTitle, episodeCode, episodeLabel, isolated, progressPercent, runtime, seasonName, timeLeft, titleFacts, type Fsk } from '@zontv/core'

/** A genre in the interface language, where it has a name there. */
export function genreName(genre: string, t: Messages): string {
  return t.genres[genre] ?? genre
}

/** Why the server converts a file, in the interface language; a reason ZonTV has no word for shows as the server names it. */
export function reasonWord(reason: string, t: Messages): string {
  const words: Partial<Record<string, string>> = t.server.reasons
  return Object.hasOwn(words, reason) ? words[reason]! : reason
}
