import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { SubtitleSize, TrackChoice } from '@zontv/core'

// The sizes are the profile's (core's profilePrefs), shared with the app.
export { isSubtitleSize, SUBTITLE_SIZES } from '@zontv/core'

/** Each size against the player's own. */
export const SUBTITLE_SCALE: Record<SubtitleSize, number> = { small: 0.8, medium: 1, large: 1.3, larger: 1.65 }

export interface Preferences {
  /** Intros skip themselves as playback reaches them. */
  skipIntros: boolean
  subtitleSize: SubtitleSize
}

export const DEFAULT_PREFERENCES: Preferences = { skipIntros: false, subtitleSize: 'medium' }

/**
 * ZonTV's own playback settings, kept in this browser for the first paint; the profile keeps them
 * too (see profile.ts), so they follow the person to other devices.
 */
export const usePreferences = create<Preferences & { set: (changes: Partial<Preferences>) => void }>()(
  persist((set) => ({ ...DEFAULT_PREFERENCES, set: (changes) => set(changes) }), { name: 'zontv.preferences' }),
)

/** This device's own settings, not the profile's: they depend on its screen. */
export interface DeviceSettings {
  /** The server converts HDR for this screen, where the browser's own conversion looks pale. */
  serverHdr: boolean
}

export const useDeviceSettings = create<DeviceSettings & { set: (changes: Partial<DeviceSettings>) => void }>()(
  persist((set) => ({ serverHdr: false, set: (changes) => set(changes) }), { name: 'zontv.device' }),
)

/** The audio and subtitles chosen per show, by series id; kept on the profile too (see profile.ts). */
export const useTrackMemory = create<{ shows: Record<string, TrackChoice>; set: (show: string, choice: TrackChoice) => void }>()(
  persist((set) => ({ shows: {}, set: (show, choice) => set((s) => ({ shows: { ...s.shows, [show]: choice } })) }), {
    name: 'zontv.tracks',
  }),
)
