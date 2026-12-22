import type { DisplayPreferencesDto } from '@jellyfin/sdk/lib/generated-client/models'
import { getDisplayPreferenceApi } from '@jellyfin/sdk/lib/utils/api/display-preference-api'
import type { Viewer } from './episodes'
import { quietly } from './errors'
import { keys } from './keys'
import { isTrackChoice, type TrackChoice } from './trackChoice'

/**
 * ZonTV's settings on the profile, which both clients read and write: the user's display
 * preferences on the server, under ZonTV's own client name, so they follow the person to every
 * device and other Jellyfin apps leave them alone. This file is the one definition of what's
 * stored there; a client that wrote it its own way would corrupt the other's.
 *
 * In CustomPrefs, as strings:
 * - `language`: `en` or `de`, the interface language chosen in Settings.
 * - `skipIntros`: `true` or `false`.
 * - `subtitleSize`: `small`, `medium`, `large` or `larger`.
 * - `pin`: the profile's PIN as pinHash(user id, PIN), or empty for none.
 * - `tracks.<series id>`: the show's TrackChoice as JSON.
 * - `hide.<series id>`: an ISO date; the show is out of "Continue watching" until one of its
 *   episodes is watched after it.
 */
const PROFILE_PREFERENCES = { displayPreferencesId: 'zontv', client: 'zontv' } as const

const TRACKS = 'tracks.'
const HIDDEN = 'hide.'

export type ProfileLanguage = 'en' | 'de'
export type SubtitleSize = 'small' | 'medium' | 'large' | 'larger'
export const SUBTITLE_SIZES: SubtitleSize[] = ['small', 'medium', 'large', 'larger']

export const isProfileLanguage = (value: unknown): value is ProfileLanguage => value === 'en' || value === 'de'
export const isSubtitleSize = (value: unknown): value is SubtitleSize => SUBTITLE_SIZES.includes(value as SubtitleSize)

type Custom = Record<string, string | null | undefined>

/** What the profile keeps, read: anything missing or not ZonTV's own format is left out. */
export interface ProfilePrefs {
  language?: ProfileLanguage
  skipIntros?: boolean
  subtitleSize?: SubtitleSize
  /** The PIN's hash, where the profile has one. */
  pin?: string
  /** Each show's tracks, by series id. */
  tracks: Record<string, TrackChoice>
  /** Shows out of "Continue watching", by series id, and since when (ISO). */
  hidden: Map<string, string>
}

function parseTrackChoice(raw: string | null | undefined): TrackChoice | undefined {
  if (!raw) return undefined
  try {
    const value: unknown = JSON.parse(raw)
    return isTrackChoice(value) ? value : undefined
  } catch {
    return undefined
  }
}

export function parseProfilePrefs(custom: Custom = {}): ProfilePrefs {
  const prefs: ProfilePrefs = { tracks: {}, hidden: new Map() }
  if (isProfileLanguage(custom.language)) prefs.language = custom.language
  if (custom.skipIntros === 'true' || custom.skipIntros === 'false') prefs.skipIntros = custom.skipIntros === 'true'
  if (isSubtitleSize(custom.subtitleSize)) prefs.subtitleSize = custom.subtitleSize
  if (custom.pin) prefs.pin = custom.pin
  for (const [key, value] of Object.entries(custom)) {
    if (key.startsWith(TRACKS)) {
      const choice = parseTrackChoice(value)
      if (choice) prefs.tracks[key.slice(TRACKS.length)] = choice
    } else if (key.startsWith(HIDDEN) && value) prefs.hidden.set(key.slice(HIDDEN.length), value)
  }
  return prefs
}

/** The stored strings for a change, key by key: pass to writeProfilePrefs. */
export const prefChanges = {
  language: (language: ProfileLanguage) => ({ language }),
  skipIntros: (on: boolean) => ({ skipIntros: String(on) }),
  subtitleSize: (size: SubtitleSize) => ({ subtitleSize: size }),
  /** A PIN's hash, or none. */
  pin: (hash: string | null) => ({ pin: hash ?? '' }),
  tracks: (seriesId: string, choice: TrackChoice) => ({ [TRACKS + seriesId]: JSON.stringify(choice) }),
  hide: (seriesId: string, at: Date = new Date()) => ({ [HIDDEN + seriesId]: at.toISOString() }),
}

/**
 * A show's remembered tracks with a change: the change wins, what it leaves out stays (choosing
 * the subtitles keeps the audio). The one merge rule, for the stored copy and every cached one.
 */
export const mergeTrackChoice = (remembered: TrackChoice | undefined, change: TrackChoice): TrackChoice => ({ ...remembered, ...change })

/** What the profile stores when a track is chosen: its stored choice, merged with the change. */
function mergedTrackChoice(custom: Custom, seriesId: string, change: TrackChoice): TrackChoice {
  return mergeTrackChoice(parseTrackChoice(custom[TRACKS + seriesId]), change)
}

/**
 * A client's cached copy of the profile's settings, with a track just chosen in a show: what each
 * client shows at once, while rememberTrackChoice stores it. Nothing cached yet stays nothing.
 */
export function withTrackChoice(prefs: ProfilePrefs | undefined, seriesId: string, change: TrackChoice): ProfilePrefs | undefined {
  return prefs && { ...prefs, tracks: { ...prefs.tracks, [seriesId]: mergeTrackChoice(prefs.tracks[seriesId], change) } }
}

/**
 * A profile's PIN, kept on the profile as a hash so it isn't readable as it is. It only keeps
 * children out of another profile on a shared device; the password stays the real lock.
 */
export function pinHash(user: string, pin: string): string {
  // FNV-1a: the web page may be opened over plain http, where the browser's own hashing isn't offered.
  let hash = 0x811c9dc5
  for (const char of `${user}:${pin}`) {
    hash ^= char.charCodeAt(0)
    hash = Math.imul(hash, 0x01000193) >>> 0
  }
  return hash.toString(16).padStart(8, '0')
}

/** The profile's display preferences as the server keeps them. */
async function readProfilePrefs({ api, userId }: Viewer, signal?: AbortSignal): Promise<DisplayPreferencesDto> {
  const { data } = await getDisplayPreferenceApi(api).getDisplayPreferences({ ...PROFILE_PREFERENCES, userId }, { signal })
  return data
}

/** The profile's ZonTV settings, read: what every client reads them with (the PIN check, the language, the tracks). */
export async function fetchProfilePrefs(viewer: Viewer, signal?: AbortSignal): Promise<ProfilePrefs> {
  return parseProfilePrefs((await readProfilePrefs(viewer, signal)).CustomPrefs ?? {})
}

/**
 * The profile's settings as a query, for each client to wrap in its own queryOptions: one key and
 * one fetch, so both clients' caches hold the same answer. `viewer` is asked only when the query
 * runs, since there's none before sign-in.
 */
export const profilePrefsOptions = (viewer: () => Viewer, user: string | undefined) => ({
  queryKey: keys.profilePrefs(user),
  queryFn: ({ signal }: { signal?: AbortSignal }) => fetchProfilePrefs(viewer(), signal),
})

// One write at a time: each reads the preferences and writes them back whole, so two at once
// would lose one's change (choosing the audio and then the subtitles, say).
let writing: Promise<void> = Promise.resolve()

/**
 * Changes some of the profile's settings, keeping the rest (other clients' keys too). `changes`
 * may be worked out from what's stored at the moment of writing.
 */
export function writeProfilePrefs(viewer: Viewer, changes: Record<string, string> | ((custom: Custom) => Record<string, string>)): Promise<void> {
  const write = writing.then(async () => {
    const prefs = await readProfilePrefs(viewer)
    const custom = prefs.CustomPrefs ?? {}
    const changed = typeof changes === 'function' ? changes(custom) : changes
    await getDisplayPreferenceApi(viewer.api).updateDisplayPreferences({
      ...PROFILE_PREFERENCES,
      userId: viewer.userId,
      displayPreferencesDto: { ...prefs, CustomPrefs: { ...custom, ...changed } },
    })
  })
  writing = write.catch(quietly('saving preferences'))
  return write
}

/**
 * Remembers a track chosen in a show on the profile, for its next episodes on any device: merged
 * with what the profile holds at the moment of writing, not with the client's own copy, since
 * another device may have chosen the subtitles meanwhile.
 */
export function rememberTrackChoice(viewer: Viewer, seriesId: string, change: TrackChoice): Promise<void> {
  return writeProfilePrefs(viewer, (custom) => prefChanges.tracks(seriesId, mergedTrackChoice(custom, seriesId, change)))
}
