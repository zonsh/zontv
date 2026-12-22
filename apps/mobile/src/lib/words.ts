import { clientWords, coreWords, type BrowseSort, type ClientWords, type CoreWords, type ProfileLanguage } from '@zontv/core'
import type { PlayerLabels } from '@zonsh/ui-native'
import { useSession } from './session'

/**
 * The app's words: core's (coreWords, and those both native apps say, clientWords), and this app's
 * own beside them, with the web's keys and wording where the two say the same. The language is the
 * profile's, as chosen in ZonTV's settings on any device, else the device's.
 */
type Shared = Omit<CoreWords, keyof ClientWords> & { [K in keyof ClientWords]: K extends keyof CoreWords ? CoreWords[K] & ClientWords[K] : ClientWords[K] }
export interface Words extends Omit<Shared, 'signIn' | 'search' | 'connection' | 'title' | 'player' | 'settings' | 'browse'> {
  /** The menu's words, each short enough to stand under its icon. */
  tabs: Record<'index' | 'shows' | 'films' | 'list' | 'search' | 'you', string>
  signIn: Shared['signIn'] & { welcome: string; serverHow: string; subtitle: (server: string) => string; withCode: string; codeLead: string; showPassword: string; hidePassword: string }
  home: { signOutConfirm: string; staySignedIn: string; empty: string; emptyHint: string; notLoaded: string; cancel: string; featured: (at: number, of: number) => string }
  search: Shared['search'] & { placeholder: string; failed: string; genres: string; clear: string }
  connection: Shared['connection'] & { offlineHint: string; unreachableHint: string }
  title: Shared['title'] & {
    back: string
    more: string
    toList: string
    offList: string
    markWatched: string
    markUnwatched: string
    unwatched: string
    takeOut: string
    cast: string
  }
  browse: Shared['browse'] & { all: string; allOf: (kind: 'movie' | 'series') => string; genres: string; sort: string; sorts: Record<BrowseSort, string>; titles: (n: number) => string; moreFailed: string }
  /** zon/ui native's player: the web player's keys, English where left out. */
  controls: Partial<PlayerLabels>
  player: Shared['player'] & { fileFailed: string }
  settings: Shared['settings'] & { signOutHint: string; server: string; serverHint: string; profile: string }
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
  tabs: { index: 'Home', shows: 'Shows', films: 'Movies', list: 'My list', search: 'Search', you: 'Profile' },
  signIn: {
    ...both.en.signIn,
    welcome: 'Your films and shows, from your own server.',
    serverHow: 'Enter its address, as you open it in a browser.',
    subtitle: (server) => `On ${server}`,
    withCode: 'Sign in with a code',
    codeLead: 'Approve this device where you’re already signed in.',
    showPassword: 'Show password',
    hidePassword: 'Hide password',
  },
  home: {
    signOutConfirm: 'Sign out of ZonTV on this device?',
    staySignedIn: 'Stay signed in',
    empty: 'Nothing here yet',
    emptyHint: 'What’s added to the library shows here.',
    notLoaded: 'Your library didn’t load',
    cancel: 'Cancel',
    featured: (at, of) => `Featured, ${at} of ${of}`,
  },
  search: { ...both.en.search, placeholder: 'Movies and shows', failed: 'The search didn’t load', genres: 'Browse by genre', clear: 'Clear' },
  connection: {
    ...both.en.connection,
    offlineHint: 'ZonTV shows what it has and catches up once you’re back online.',
    unreachableHint: 'Your connection works, but the server doesn’t answer. ZonTV keeps trying.',
  },
  title: {
    ...both.en.title,
    back: 'Back',
    more: 'More',
    toList: 'Add to My list',
    offList: 'Remove from My list',
    markWatched: 'Mark as watched',
    markUnwatched: 'Mark as not watched',
    unwatched: 'Not watched',
    takeOut: 'Remove from Continue watching',
    cast: 'Cast and crew',
  },
  browse: {
    ...both.en.browse,
    all: 'All',
    allOf: (kind) => (kind === 'movie' ? 'All movies' : 'All shows'),
    genres: 'Genres',
    sort: 'Sort',
    sorts: { added: 'New', rating: 'Rating', year: 'Year', title: 'A–Z' },
    titles: (n) => `${n} ${n === 1 ? 'title' : 'titles'}`,
    moreFailed: 'The next titles didn’t load.',
  },
  controls: {
    // The keys both players share are core's (playerControls), as the web player says them; then
    // native's own, in its English where left out.
    ...both.en.playerControls,
    upNext: both.en.player.upNext,
    nextTitle: both.en.player.nextTitle,
    playNow: both.en.player.playNow,
    skipIntro: both.en.player.skip.intro,
    skipCredits: both.en.player.skip.credits,
    skipRecap: both.en.player.skip.recap,
    watched: both.en.title.percentWatched,
  },
  player: { ...both.en.player, fileFailed: 'The file didn’t play on this device.' },
  settings: {
    ...both.en.settings,
    signOutHint: 'Your other devices stay signed in. Signing in here again takes your password.',
    server: 'Server',
    serverHint: 'Signing in to another one replaces the profiles on this device.',
    profile: 'Profile',
  },
}

const de: Words = {
  ...both.de,
  tabs: { index: 'Start', shows: 'Serien', films: 'Filme', list: 'Liste', search: 'Suche', you: 'Profil' },
  signIn: {
    ...both.de.signIn,
    welcome: 'Deine Filme und Serien, von deinem eigenen Server.',
    serverHow: 'Gib seine Adresse ein, wie du ihn im Browser öffnest.',
    subtitle: (server) => `Auf ${server}`,
    withCode: 'Mit einem Code anmelden',
    codeLead: 'Bestätige dieses Gerät dort, wo du schon angemeldet bist.',
    showPassword: 'Passwort zeigen',
    hidePassword: 'Passwort verbergen',
  },
  home: {
    signOutConfirm: 'ZonTV auf diesem Gerät abmelden?',
    staySignedIn: 'Angemeldet bleiben',
    empty: 'Noch nichts hier',
    emptyHint: 'Was in die Mediathek kommt, erscheint hier.',
    notLoaded: 'Deine Mediathek wurde nicht geladen',
    cancel: 'Abbrechen',
    featured: (at, of) => `Vorgestellt, ${at} von ${of}`,
  },
  search: { ...both.de.search, placeholder: 'Filme und Serien', failed: 'Die Suche wurde nicht geladen', genres: 'Nach Genre stöbern', clear: 'Leeren' },
  connection: {
    ...both.de.connection,
    offlineHint: 'ZonTV zeigt, was es hat, und holt den Rest nach, sobald du wieder online bist.',
    unreachableHint: 'Deine Verbindung steht, aber der Server antwortet nicht. ZonTV versucht es weiter.',
  },
  title: {
    ...both.de.title,
    back: 'Zurück',
    more: 'Mehr',
    toList: 'Zu Meine Liste hinzufügen',
    offList: 'Aus Meine Liste entfernen',
    markWatched: 'Als gesehen markieren',
    markUnwatched: 'Als nicht gesehen markieren',
    unwatched: 'Ungesehen',
    takeOut: 'Aus Weiterschauen entfernen',
    cast: 'Besetzung und Stab',
  },
  browse: {
    ...both.de.browse,
    all: 'Alle',
    allOf: (kind) => (kind === 'movie' ? 'Alle Filme' : 'Alle Serien'),
    genres: 'Genres',
    sort: 'Sortieren',
    sorts: { added: 'Neu', rating: 'Bewertung', year: 'Jahr', title: 'A–Z' },
    titles: (n) => `${n} Titel`,
    moreFailed: 'Die nächsten Titel wurden nicht geladen.',
  },
  controls: {
    ...both.de.playerControls,
    settings: 'Geschwindigkeit',
    live: 'Live',
    showLength: 'Gesamtlänge zeigen',
    showTimeLeft: 'Restzeit zeigen',
    upNext: both.de.player.upNext,
    upNextIn: (s) => `Als Nächstes in ${s}`,
    nextTitle: both.de.player.nextTitle,
    playNow: both.de.player.playNow,
    playNext: 'Abspielen',
    hide: 'Ausblenden',
    hideUpNext: 'Nächste Folge ausblenden',
    upNextCountdown: 'Zeit, bis die nächste Folge startet',
    skipIntro: both.de.player.skip.intro,
    skipCredits: both.de.player.skip.credits,
    skipRecap: both.de.player.skip.recap,
    brightness: 'Helligkeit',
    watched: both.de.title.percentWatched,
  },
  player: { ...both.de.player, fileFailed: 'Die Datei ließ sich auf diesem Gerät nicht abspielen.' },
  settings: {
    ...both.de.settings,
    signOutHint: 'Deine anderen Geräte bleiben angemeldet. Zum erneuten Anmelden hier brauchst du dein Passwort.',
    server: 'Server',
    serverHint: 'Die Anmeldung an einem anderen ersetzt die Profile auf diesem Gerät.',
    profile: 'Profil',
  },
}

const CATALOGS: Record<ProfileLanguage, Words> = { en, de }

/** The device's language, where it's one ZonTV speaks. */
function deviceLanguage(): ProfileLanguage {
  return Intl.DateTimeFormat().resolvedOptions().locale.toLowerCase().startsWith('de') ? 'de' : 'en'
}

/** The words for a language: the profile's where it chose one in ZonTV's settings, else the device's. */
function wordsFor(language: ProfileLanguage | undefined): Words {
  return CATALOGS[language ?? deviceLanguage()]
}

/** The words now, outside React (setting up playback). */
export function getWords(): Words {
  return wordsFor(useSession.getState().session?.language)
}

/** The words, updating when the profile's language changes. */
export function useWords(): Words {
  return wordsFor(useSession((s) => s.session?.language))
}
