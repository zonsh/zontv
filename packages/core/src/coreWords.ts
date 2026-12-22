import type { ProfileLanguage } from './profilePrefs'
import type { TrackWords } from './trackLabels'
import { count, type DurationWords, type EpisodeWords, type ErrorWords, type FactWords, type NumberWords, type PlayerControlWords, type PlayWords, type SharedWords, type SignInWords } from './words'

/** Every word core's functions say, and those both clients share, in one language. */
export type CoreWords = TrackWords &
  NumberWords &
  EpisodeWords &
  DurationWords &
  ErrorWords &
  FactWords &
  PlayWords &
  SignInWords &
  SharedWords &
  PlayerControlWords

/**
 * A length as a screen reader says it, each unit as `count` names it: "1 hour 5 seconds". Units
 * that are zero are left out, the seconds too unless nothing else is left ("0 seconds"), so an
 * exact hour is "1 hour", not "1 hour 0 seconds".
 */
const spokenLength =
  (hour: [string, string], minute: [string, string], second: [string, string]) =>
  (seconds: number): string => {
    const all = Math.max(0, Math.floor(seconds || 0))
    const parts: [number, [string, string]][] = [
      [Math.floor(all / 3600), hour],
      [Math.floor((all % 3600) / 60), minute],
      [all % 60, second],
    ]
    const said = parts.filter(([n]) => n > 0).map(([n, [one, other]]) => count(n, one, other))
    return said.length ? said.join(' ') : count(0, ...second)
  }

/** Retry, once per language: the errors' and the players' are the same word. */
const RETRY: Record<ProfileLanguage, string> = { en: 'Try again', de: 'Nochmal versuchen' }

/**
 * The words core's functions need, and those both clients say about what core owns (SharedWords),
 * written once: both clients' catalogs spread them into their
 * own (`player: { ...coreWords.de.player, ... }`) and say a word differently only on purpose, so
 * a track's name or an error reads the same on the web and on the phone, and core's tests check
 * the words people see.
 */
export const coreWords: Record<ProfileLanguage, CoreWords> = {
  en: {
    locale: 'en',
    title: {
      episodeCode: (season, episode) => `S${season}:E${episode}`,
      specialCode: (episode) => `Special ${episode}`,
      seasonNumber: (n) => `Season ${n}`,
      specials: 'Specials',
      runtime: (minutes) => `${minutes} min.`,
      minutesLeft: (minutes) => `${minutes} min. left`,
      seasons: (n) => count(n, 'season', 'seasons'),
      play: 'Play',
      resume: 'Resume',
      playEpisode: (code) => `Play ${code}`,
      resumeEpisode: (code) => `Resume ${code}`,
      notLoaded: 'This title didn’t load',
      noEpisodes: 'No episodes to play yet',
      percentWatched: (percent) => `${percent}% watched`,
      showMore: 'Show more',
      showLess: 'Show less',
      watched: 'Watched',
      rating: 'Rating',
      season: 'Season',
    },
    player: {
      bitrate: (megabits) => `${megabits} Mbit/s`,
      unknownLanguage: 'Unknown',
      forced: 'Forced',
      originalAudio: 'Original',
      signsSongs: 'Signs & Songs',
      sdh: 'SDH',
      fullSubtitles: 'Full',
      honorifics: 'Honorifics',
      dubtitles: 'Dubtitles',
      skip: { intro: 'Skip intro', recap: 'Skip recap', credits: 'Skip credits' },
      upNext: 'Up next',
      playNow: 'Play now',
      stillWatching: 'Still watching?',
      nextTitle: (title) => `Up next: ${title}`,
      cannotPlay: 'This title can’t be played right now: the server couldn’t prepare it for this device.',
      streamStopped: 'The stream stopped. Try again to go on watching.',
    },
    rows: {
      continueWatching: 'Continue watching',
    },
    search: {
      found: (n) => count(n, 'result', 'results'),
      foundFor: (n, term) => `${count(n, 'result', 'results')} for “${term}”`,
      nothing: (term) => `Nothing found for “${term}”`,
    },
    playerControls: {
      play: 'Play',
      pause: 'Pause',
      playAgain: 'Play again',
      back: 'Back',
      skipBack: (seconds) => `Back ${seconds} seconds`,
      skipForward: (seconds) => `Forward ${seconds} seconds`,
      seek: 'Seek',
      duration: spokenLength(['hour', 'hours'], ['minute', 'minutes'], ['second', 'seconds']),
      position: (time, total) => `${time} of ${total}`,
      subtitles: 'Subtitles',
      subtitlesOff: 'Off',
      audio: 'Audio',
      audioAndSubtitles: 'Audio and subtitles',
      speed: 'Speed',
      normalSpeed: 'Normal',
      rate: (rate) => `${rate}×`,
      pictureInPicture: 'Picture in picture',
      fullScreen: 'Full screen',
      exitFullScreen: 'Exit full screen',
      loading: 'Loading video',
      error: 'This video can’t be played.',
      retry: RETRY.en,
      jumped: (seconds) => `${seconds < 0 ? '−' : '+'}${Math.abs(seconds)} s`,
      volume: 'Volume',
    },
    connection: {
      offline: 'You’re offline',
      unreachable: 'The server isn’t reachable',
    },
    errors: {
      signedOut: 'Your sign-in on this device has ended.',
      unreachable: (server) => `ZonTV can’t reach ${server} right now.`,
      theServer: 'the server',
      notFound: 'This isn’t there (any more): it may have been replaced or removed.',
      forbidden: 'This profile isn’t allowed to open this.',
      other: 'Something went wrong on the server. Try again in a moment.',
      offline: 'This device has no connection right now. ZonTV carries on as soon as it’s back.',
      retry: RETRY.en,
    },
    signIn: {
      refused: 'This profile can’t sign in here: it’s locked after too many wrong passwords, or only allowed at home.',
      triesLeft: (tries) =>
        tries > 1
          ? `${tries} more tries before this profile is locked.`
          : tries === 1
            ? 'One more try before this profile is locked.'
            : 'That was one too many: the profile is probably locked now, until an admin unlocks it.',
    },
  },
  de: {
    locale: 'de',
    title: {
      episodeCode: (season, episode) => `S${season}:F${episode}`,
      specialCode: (episode) => `Special ${episode}`,
      seasonNumber: (n) => `Staffel ${n}`,
      specials: 'Specials',
      runtime: (minutes) => `${minutes} Min.`,
      minutesLeft: (minutes) => `Noch ${minutes} Min.`,
      seasons: (n) => count(n, 'Staffel', 'Staffeln'),
      play: 'Abspielen',
      resume: 'Fortsetzen',
      playEpisode: (code) => `${code} abspielen`,
      resumeEpisode: (code) => `${code} fortsetzen`,
      notLoaded: 'Dieser Titel wurde nicht geladen',
      noEpisodes: 'Noch keine Folgen zum Abspielen',
      percentWatched: (percent) => `${percent} % gesehen`,
      showMore: 'Mehr anzeigen',
      showLess: 'Weniger anzeigen',
      watched: 'Gesehen',
      rating: 'Bewertung',
      season: 'Staffel',
    },
    player: {
      bitrate: (megabits) => `${megabits} Mbit/s`,
      unknownLanguage: 'Unbekannt',
      forced: 'Nur Einblendungen',
      originalAudio: 'Originalton',
      signsSongs: 'Signs & Songs',
      sdh: 'Für Hörgeschädigte',
      fullSubtitles: 'Vollständig',
      honorifics: 'Mit Ehrentiteln',
      dubtitles: 'Zum Dub',
      skip: { intro: 'Intro überspringen', recap: 'Rückblick überspringen', credits: 'Abspann überspringen' },
      upNext: 'Als Nächstes',
      playNow: 'Jetzt abspielen',
      stillWatching: 'Schaust du noch?',
      nextTitle: (title) => `Als Nächstes: ${title}`,
      cannotPlay: 'Dieser Titel lässt sich gerade nicht abspielen: Der Server konnte ihn für dieses Gerät nicht vorbereiten.',
      streamStopped: 'Die Übertragung ist abgebrochen. Versuch es noch einmal, um weiterzuschauen.',
    },
    rows: {
      continueWatching: 'Weiterschauen',
    },
    search: {
      found: (n) => count(n, 'Treffer', 'Treffer'),
      foundFor: (n, term) => `${count(n, 'Treffer', 'Treffer')} für „${term}“`,
      nothing: (term) => `Nichts gefunden für „${term}“`,
    },
    playerControls: {
      play: 'Abspielen',
      pause: 'Pause',
      playAgain: 'Noch einmal abspielen',
      back: 'Zurück',
      skipBack: (seconds) => `${seconds} Sekunden zurück`,
      skipForward: (seconds) => `${seconds} Sekunden vor`,
      seek: 'Zeitleiste',
      duration: spokenLength(['Stunde', 'Stunden'], ['Minute', 'Minuten'], ['Sekunde', 'Sekunden']),
      position: (time, total) => `${time} von ${total}`,
      subtitles: 'Untertitel',
      subtitlesOff: 'Aus',
      audio: 'Audio',
      audioAndSubtitles: 'Audio und Untertitel',
      speed: 'Geschwindigkeit',
      normalSpeed: 'Normal',
      rate: (rate) => `${String(rate).replace('.', ',')}×`,
      pictureInPicture: 'Bild-im-Bild',
      fullScreen: 'Vollbild',
      exitFullScreen: 'Vollbild beenden',
      loading: 'Video wird geladen',
      error: 'Dieses Video kann nicht abgespielt werden.',
      retry: RETRY.de,
      jumped: (seconds) => `${seconds < 0 ? '−' : '+'}${Math.abs(seconds)} s`,
      volume: 'Lautstärke',
    },
    connection: {
      offline: 'Du bist offline',
      unreachable: 'Der Server ist nicht erreichbar',
    },
    errors: {
      signedOut: 'Deine Anmeldung auf diesem Gerät ist abgelaufen.',
      unreachable: (server) => `ZonTV erreicht ${server} gerade nicht.`,
      theServer: 'den Server',
      notFound: 'Das gibt es nicht (mehr): Vielleicht wurde es ersetzt oder entfernt.',
      forbidden: 'Dieses Profil darf das nicht öffnen.',
      other: 'Auf dem Server ist etwas schiefgelaufen. Versuch es gleich noch einmal.',
      offline: 'Dieses Gerät hat gerade keine Verbindung. Sobald sie wieder da ist, geht es weiter.',
      retry: RETRY.de,
    },
    signIn: {
      refused: 'Dieses Profil kann sich hier nicht anmelden: Es ist nach zu vielen falschen Passwörtern gesperrt oder nur zu Hause freigegeben.',
      triesLeft: (tries) =>
        tries > 1
          ? `Noch ${tries} Versuche, dann wird das Profil gesperrt.`
          : tries === 1
            ? 'Noch ein Versuch, dann wird das Profil gesperrt.'
            : 'Das war einer zu viel: Das Profil ist jetzt wahrscheinlich gesperrt, bis ein Admin es wieder freigibt.',
    },
  },
}
