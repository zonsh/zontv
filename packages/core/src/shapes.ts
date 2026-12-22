/**
 * The shapes core hands to a client's player and screens. They are core's own, not a design
 * system's props: each client maps them to its components where it uses them (the app in one
 * adapter file for zon/ui native; the web beside each zon/ui feature: episodeList.ts for seasons,
 * timeline.ts for segments, versions.ts for tracks), so the logic behind them is written once.
 */

/** An audio or subtitle track as a menu offers it. */
export interface TrackOption {
  /** The stream's index in the file, as Jellyfin numbers it (not the player engine's own id). */
  id: number
  /** What the menu says: "German · Signs & Songs", "Japanese · Original". */
  label: string
  /** The track's place in the menu, 0 first: the viewer's languages before the rest. */
  order: number
  /** BCP 47: `de`, `ja`, `es-419`; `und` where the file doesn't say. */
  language: string
}

/** A part of an episode the player can skip, from the server's media segments. */
export interface Segment {
  kind: 'intro' | 'credits' | 'recap'
  startMs: number
  endMs: number
}

/** One episode in a season's list. */
export interface EpisodeEntry {
  id: string
  /** Its number in the season, where it has one. */
  number?: number
  title: string
  description?: string
  /** A 16:9 still, where the server has one. */
  image?: string
  /** "24 min." in the viewer's language. */
  duration?: string
  /** 0 to 1; 1 once watched. */
  progress: number
  played: boolean
}

/** A season in a show's season list, with its episodes once they have been loaded. */
export interface SeasonEntry {
  id: string
  /** "Season 2", "Specials", or the season's own name ("The Final Season"). */
  label: string
  /** How many episodes it has, where the server says. */
  count?: number
  /** Not there until loaded: a list loads a season as it's opened. */
  episodes?: EpisodeEntry[]
}
