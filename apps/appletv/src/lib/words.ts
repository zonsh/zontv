import { clientWords, coreWords, type ClientWords, type CoreWords, type ProfileLanguage } from '@zontv/core'
import { useSession } from './session'

/**
 * The app's words: core's (coreWords, and those both native apps say, clientWords), and this app's
 * own beside them, with the web's keys and wording where the two say the same. The language is the
 * profile's, chosen on any device, else the Apple TV's.
 */
type Shared = Omit<CoreWords, keyof ClientWords> & { [K in keyof ClientWords]: K extends keyof CoreWords ? CoreWords[K] & ClientWords[K] : ClientWords[K] }
export interface Words extends Omit<Shared, 'signIn' | 'search' | 'player' | 'settings'> {
  signIn: Shared['signIn'] & { codeLead: string; withCode: string }
  search: Shared['search'] & { space: string; erase: string; clear: string; keyboard: string }
  player: Shared['player'] & { fileFailed: string }
  settings: Shared['settings'] & { signOutHint: string; subtitleSize: string; subtitleSizeHint: string; subtitleSizeValue: string }
}

const shared = (language: ProfileLanguage): Shared => {
  const [core, client] = [coreWords[language], clientWords[language]]
  return {
    ...core,
    ...client,
    signIn: { ...core.signIn, ...client.signIn },
    title: { ...core.title, ...client.title },
    rows: { ...core.rows, ...client.rows },
    search: { ...core.search, ...client.search },
    player: { ...core.player, ...client.player },
  }
}

const both = { en: shared('en'), de: shared('de') }

const en: Words = {
  ...both.en,
  signIn: { ...both.en.signIn, codeLead: 'Easiest with your phone: no typing with the remote.', withCode: 'Sign in with your phone' },
  search: { ...both.en.search, space: 'Space', erase: 'Delete', clear: 'Clear', keyboard: 'Type' },
  player: { ...both.en.player, fileFailed: 'The file didn’t play on this Apple TV.' },
  settings: {
    ...both.en.settings,
    signOutHint: 'Signs this profile out on this Apple TV. Your other devices stay signed in.',
    subtitleSize: 'Subtitle size and style',
    subtitleSizeHint: 'Apple TV draws the subtitles: their size and style are under Settings, Accessibility, Subtitles and Captioning.',
    subtitleSizeValue: 'Apple TV settings',
  },
}

const de: Words = {
  ...both.de,
  signIn: { ...both.de.signIn, codeLead: 'Am einfachsten mit dem Handy: kein Tippen mit der Fernbedienung.', withCode: 'Mit dem Handy anmelden' },
  search: { ...both.de.search, space: 'Leerzeichen', erase: 'Löschen', clear: 'Leeren', keyboard: 'Tippen' },
  player: { ...both.de.player, fileFailed: 'Die Datei ließ sich auf diesem Apple TV nicht abspielen.' },
  settings: {
    ...both.de.settings,
    signOutHint: 'Meldet dieses Profil auf diesem Apple TV ab. Deine anderen Geräte bleiben angemeldet.',
    subtitleSize: 'Größe und Stil der Untertitel',
    subtitleSizeHint: 'Apple TV zeichnet die Untertitel: Größe und Stil stehen in den Einstellungen unter Bedienungshilfen, Untertitel.',
    subtitleSizeValue: 'Apple-TV-Einstellungen',
  },
}

const CATALOGS: Record<ProfileLanguage, Words> = { en, de }

const wordsFor = (language: ProfileLanguage | undefined): Words =>
  CATALOGS[language ?? (Intl.DateTimeFormat().resolvedOptions().locale.toLowerCase().startsWith('de') ? 'de' : 'en')]

/** The words now, outside React. */
export const getWords = (): Words => wordsFor(useSession.getState().session?.language)
/** The words, following the profile's language. */
export const useWords = (): Words => wordsFor(useSession((s) => s.session?.language))
