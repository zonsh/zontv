import type { MediaStream } from '@jellyfin/sdk/lib/generated-client/models'
import { languageDisplayName } from './languageNames'
import { bcp47, ISO_639_2 } from './languages'
import { SIGNS_AND_SONGS, SPECIAL_AUDIO, subtitleKind } from './tracks'
import { streamIndex } from './ids'

/** The words the track names need, in the viewer's language; an app's catalog has them. */
export interface TrackWords {
  /** BCP 47, for the language names. */
  locale: string
  player: {
    unknownLanguage: string
    forced: string
    originalAudio: string
    signsSongs: string
    sdh: string
    /** A full track beside another full one in its language: "Full", "Vollständig". */
    fullSubtitles: string
    /** English with Japanese honorifics kept ("-san", "-senpai"), as fansub releases mark them. */
    honorifics: string
    /** Subtitles that follow the dub's script: "Dubtitles", "Zum Dub". */
    dubtitles: string
  }
}

/**
 * The names the menus give audio and subtitle tracks: the language in the viewer's own, and what
 * tells two in one language apart. Built from the tracks' language codes and flags; the names in
 * the files ("Deutsch", "日本語 [Original]", a release's "English - Full Subtitles [MTBB]
 * (ASS)") only add what those don't say, and what a viewer understands of that.
 */

/** Historic language codes releases use for today's languages: "enm" marks English with honorifics. */
const HISTORIC: Record<string, string> = { enm: 'en', ang: 'en', gmh: 'de', goh: 'de', frm: 'fr', fro: 'fr' }

/** Whether a language has a name: a code nobody knows has none. */
const known = (tag: string): boolean => languageDisplayName('en', tag) !== undefined

/**
 * The language a stream is in, as BCP 47. A file tags Latin American Spanish and Brazilian
 * Portuguese as plain `spa` and `por`; its track name ("Español (Latinoamérica)") tells.
 * A historic code ("enm", Middle English, for honorifics) is today's language, and a track
 * with no language or one Intl doesn't know is English or German where its name says so.
 */
export function streamLanguage(s: MediaStream): string {
  const tag = bcp47(s.Language)
  const title = s.Title ?? ''
  if (HISTORIC[tag]) return HISTORIC[tag]
  if (tag === 'es' && /latino|am[eé]rica|\b419\b|\bLA\b/i.test(title)) return 'es-419'
  if (tag === 'pt' && /bra[sz]il|\bBR\b/i.test(title)) return 'pt-BR'
  if (tag === 'und' || !known(tag)) {
    if (/\b(english|englisch)\b/i.test(title)) return 'en'
    if (/\b(german|deutsch)\b/i.test(title)) return 'de'
  }
  return tag
}

/** A language in the viewer's own: "German" for an English one, "Deutsch" for a German one. */
function languageName(s: MediaStream, t: TrackWords): string {
  const tag = streamLanguage(s)
  if (tag === 'und') return s.Title || t.player.unknownLanguage
  const name = languageDisplayName(t.locale, tag)
  return name ? name.charAt(0).toLocaleUpperCase(t.locale) + name.slice(1) : (s.Language ?? tag)
}

/** Subtitle formats and release sources: words that mean nothing to a viewer. */
const NOISE = new Set([
  // Formats.
  'pgs', 'pgssub', 'sup', 'vobsub', 'dvdsub', 'idx', 'ass', 'ssa', 'srt', 'subrip', 'vtt', 'webvtt', 'ttml', 'text', 'styled',
  // Sources and services.
  'cr', 'crunchyroll', 'nf', 'netflix', 'amzn', 'amazon', 'bili', 'bilibili', 'b-global', 'fansub', 'fansubs', 'bd', 'bluray', 'blu-ray',
  'web', 'web-dl', 'webrip', 'dsnp', 'disney+', 'hidive', 'funi', 'funimation', 'vrv', 'adn', 'wakanim', 'hulu', 'atvp', 'hmax', 'retail',
  // What every subtitle track is.
  'subtitle', 'subtitles', 'subs', 'sub', 'untertitel', 'track', 'spur',
  // How the release made it.
  'ocr', 'modified', 'edited', 'retimed', 'fixed', 'cleaned',
])
const FULL = /^(full|komplett|vollst[aä]ndige?n?|dialog(ue)?s?|complete)$/i
const HONORIFICS = /^(honorifics?|ehrentiteln?)$/i
const DUBTITLES = /^(dubtitles?|dub-?titles?|dub)$/i
const SDH_WORD = /^(sdh|cc|hi)$/i

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const phrase = (text: string) => new RegExp(`(?<![\\p{L}\\p{N}])${escape(text)}(?![\\p{L}\\p{N}])`, 'giu')

interface NameParts {
  /** What's left of the name once the language, tags, formats and sources are taken out. */
  rest: string
  full: boolean
  honorifics: boolean
  dubtitles: boolean
}

/**
 * What a track's name says beyond its language and tags. Library managers name tracks by their language
 * in itself ("Deutsch", "日本語") with a tag ("[Original]", "(Forced)", "(Signs & Songs)"); other
 * releases add a group in brackets, the format, the source and the language again in English
 * ("Deutsch - Vollständige Untertitel [GER BD] (PGS)"). None of that is new to the viewer; what
 * is ("Full", honorifics, dubtitles) is marked, for the labels to say in the viewer's words.
 */
function nameParts(s: MediaStream, t: TrackWords): NameParts {
  const tag = streamLanguage(s)
  const base = tag.split('-')[0]!
  const title = s.Title ?? ''
  // A group's tag in brackets goes, but not what it says of the track: "[Full+Honorifics]".
  const tags = [...title.matchAll(/\[([^\]]*)\]|\{([^}]*)\}/g)].flatMap((m) => (m[1] ?? m[2] ?? '').split(/[\s+&,/|]+/))
  let text = title
    .replace(/\[[^\]]*\]|\{[^}]*\}/g, ' ')
    .replace(/signs?\s*(&|and|\+)\s*songs?|\b(original|forced|erzwungen)\b|closed captions?/gi, ' ')
  // The language by every name it goes by: its own, English, the viewer's, and its codes.
  const names = [languageDisplayName(tag, tag), languageDisplayName(base, base), languageDisplayName('en', tag), languageDisplayName('en', base), languageDisplayName(t.locale, tag), languageDisplayName(t.locale, base)]
  const codes = [base, ...Object.entries(ISO_639_2).flatMap(([code, two]) => (two === base ? [code] : [])), ...Object.entries(HISTORIC).flatMap(([code, today]) => (today === base ? [code] : []))]
  for (const name of [...names, ...codes].filter((n): n is string => !!n).sort((a, b) => b.length - a.length)) text = text.replace(phrase(name), ' ')
  const parts: NameParts = { rest: '', full: false, honorifics: bcp47(s.Language) === 'enm', dubtitles: false }
  const kept: string[] = []
  for (const tag of tags) {
    if (FULL.test(tag)) parts.full = true
    else if (HONORIFICS.test(tag)) parts.honorifics = true
    else if (DUBTITLES.test(tag)) parts.dubtitles = true
  }
  for (const word of text.split(/[\s()|/,:;·–—]+/u)) {
    const bare = word.replace(/^[.\-_]+|[.\-_]+$/g, '')
    // Nothing, or a number: a release's count of its tracks ("English (2)").
    if (!bare || /^\d+$/.test(bare)) continue
    if (FULL.test(bare)) parts.full = true
    else if (HONORIFICS.test(bare)) parts.honorifics = true
    else if (DUBTITLES.test(bare)) parts.dubtitles = true
    else if (!NOISE.has(bare.toLowerCase()) && !SDH_WORD.test(bare)) kept.push(bare)
  }
  parts.rest = kept.join(' ')
  return parts
}

/** What a track's name says beyond its language, as it stands: for an audio track with nothing else to tell it by. */
function nameDetail(s: MediaStream, t: TrackWords): string | undefined {
  const { rest, honorifics, dubtitles } = nameParts(s, t)
  return [honorifics && t.player.honorifics, dubtitles && t.player.dubtitles, rest].filter(Boolean).join(' · ') || undefined
}

/** What tells a stream apart from the others in its language (`siblings`, itself among them). */
export type TrackDetail = (s: MediaStream, siblings: MediaStream[]) => string | undefined

/**
 * Labels for a set of streams, unique within the set: the language, then what tells two apart.
 * What a stream always says about itself (`always`: forced, a commentary, the original audio)
 * shows even when its language is the only one. Two that nothing tells apart are numbered:
 * "German", "German 2".
 */
export function labels(
  streams: MediaStream[],
  detail: TrackDetail,
  t: TrackWords,
  always: (s: MediaStream) => string | undefined = () => undefined,
): Map<number, string> {
  const base = new Map(streams.map((s) => [streamIndex(s), languageName(s, t)]))
  const siblingsOf = (name: string) => streams.filter((s) => base.get(streamIndex(s)) === name)
  const out = new Map<number, string>()
  for (const s of streams) {
    const name = base.get(streamIndex(s))!
    const siblings = siblingsOf(name)
    const shown = siblings.length > 1 ? [always(s), detail(s, siblings)].find(Boolean) : always(s)
    const label = [name, shown].filter(Boolean).join(' · ')
    let unique = label
    for (let n = 2; [...out.values()].includes(unique); n++) unique = `${label} ${n}`
    out.set(streamIndex(s), unique)
  }
  return out
}

/** Two audio tracks in one language, told apart by their sound: Atmos, then codec and channels. */
export function audioDetail(t: TrackWords): TrackDetail {
  return (s) => {
    if (/atmos/i.test(s.Profile ?? '') || /atmos/i.test(s.DisplayTitle ?? '')) return 'Atmos'
    const channels = s.ChannelLayout ?? (s.Channels ? `${s.Channels}ch` : undefined)
    return [s.Codec?.toUpperCase(), channels].filter(Boolean).join(' ') || nameDetail(s, t)
  }
}

/** A commentary beside the main track, and an anime's original Japanese ("[Original]"). */
export function audioAlways(t: TrackWords) {
  return (s: MediaStream): string | undefined => {
    if (s.Title && SPECIAL_AUDIO.test(s.Title)) return nameDetail(s, t) ?? s.Title
    if (/\[original\]/i.test(s.Title ?? '')) return t.player.originalAudio
    return undefined
  }
}

/** Forced subtitles say so, even as the only ones in their language: they don't translate everything. */
export function subtitleAlways(t: TrackWords) {
  return (s: MediaStream): string | undefined => {
    if (subtitleKind(s) !== 'signs') return undefined
    return SIGNS_AND_SONGS.test(s.Title ?? '') ? t.player.signsSongs : t.player.forced
  }
}

/**
 * Two subtitle tracks in one language, told apart: for the hard of hearing; with honorifics; to
 * the dub; else what the name adds. "Full" says something only beside another full track: beside
 * signs and songs, or SDH, the plain track is just the language.
 */
export function subtitleDetail(t: TrackWords): TrackDetail {
  return (s, siblings) => {
    if (subtitleKind(s) === 'sdh') return t.player.sdh
    const { rest, full, honorifics, dubtitles } = nameParts(s, t)
    const said = [honorifics && t.player.honorifics, dubtitles && t.player.dubtitles, rest].filter(Boolean).join(' · ')
    if (said) return said
    const anotherFull = siblings.some((o) => o !== s && subtitleKind(o) === 'full')
    return full && anotherFull ? t.player.fullSubtitles : undefined
  }
}
