import type { ProfileLanguage } from '@zontv/core'
import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { de } from './de'
import { en, type Messages } from './en'

export type { Messages }
// The profile keeps the language (core's ProfileLanguage), so the interface offers the same ones.
export type Language = ProfileLanguage

/** Each language by its own name, as the language setting lists them. */
export const LANGUAGES: { value: Language; name: string }[] = [
  { value: 'en', name: 'English' },
  { value: 'de', name: 'Deutsch' },
]

// Both languages in the first download, on purpose: the first paint is in the right one at once,
// and a switch in Settings applies without waiting. Loading German on demand would save about a
// tenth of the entry chunk and cost every German start a round trip before its first words.
const CATALOGS: Record<Language, Messages> = { en, de }

/** Until one is chosen: German for a German browser, English otherwise. */
function browserLanguage(): Language {
  return navigator.language.toLowerCase().startsWith('de') ? 'de' : 'en'
}

/**
 * The interface language, kept in this browser so the first paint is already right; the profile
 * keeps it too (see profile.ts), so it follows the person to other devices.
 */
export const useLanguage = create<{ language: Language; setLanguage: (language: Language) => void }>()(
  persist((set) => ({ language: browserLanguage(), setLanguage: (language) => set({ language }) }), {
    name: 'zontv.language',
  }),
)

/** The words for the current language; components using it update when it changes. */
export function useT(): Messages {
  return CATALOGS[useLanguage((s) => s.language)]
}

/** The same outside React: for code that runs once, like setting up playback. */
export function getT(): Messages {
  return CATALOGS[useLanguage.getState().language]
}
