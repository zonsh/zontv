/** What a subtitle track is for: only signs and songs (forced), everything said, or that for the hard of hearing. */
export type SubtitleKind = 'signs' | 'full' | 'sdh'

const KINDS: SubtitleKind[] = ['signs', 'full', 'sdh']

/** A subtitle track by what it is, so the same one is found in the next episode. */
export interface SubtitleChoice {
  /** BCP 47, as the player has it: `de`, `en`. */
  language: string
  forced: boolean
  /** Signs and songs, or everything: kept apart even where neither is marked forced (anime releases). */
  kind?: SubtitleKind
  /** The release's own name for it ("English Full [Kaizoku]"), to tell two of a kind apart. */
  title?: string
}

/** What the viewer last chose in a show, for its next episodes. */
export interface TrackChoice {
  /** The audio's language, BCP 47. */
  audio?: string
  subtitle?: SubtitleChoice | 'off'
}

export function isTrackChoice(value: unknown): value is TrackChoice {
  if (!value || typeof value !== 'object') return false
  const { audio, subtitle } = value as Record<string, unknown>
  const isSubtitle = (s: unknown) => {
    if (s === 'off') return true
    if (!s || typeof s !== 'object') return false
    const { language, forced, kind, title } = s as SubtitleChoice
    return (
      typeof language === 'string' &&
      typeof forced === 'boolean' &&
      (kind === undefined || KINDS.includes(kind)) &&
      (title === undefined || typeof title === 'string')
    )
  }
  return (audio === undefined || typeof audio === 'string') && (subtitle === undefined || isSubtitle(subtitle))
}
