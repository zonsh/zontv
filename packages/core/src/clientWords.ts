import type { ProfileLanguage } from './profilePrefs'

/**
 * The words the native apps (Apple TV, phone and tablet) say alike, beside coreWords: each app's
 * catalog spreads them into its own and adds what only it says ("on this Apple TV").
 */
export interface ClientWords {
  nav: { home: string; shows: string; movies: string; myList: string; search: string; settings: string }
  signIn: {
    serverTitle: string
    serverLead: string
    server: string
    serverExample: string
    next: string
    insecure: string
    noServer: string
    title: string
    codeSteps: string[]
    waiting: string
    codeDisabled: string
    codeExpired: string
    newCode: string
    withPassword: string
    otherServer: string
    username: string
    password: string
    submit: string
    wrongPassword: string
    unreachable: string
    ended: string
    backToProfiles: string
  }
  profiles: { title: string; add: string; pin: (name: string) => string; wrongPin: string; admin: string; notOpened: string; erase: string }
  title: { startOver: string; moreInfo: string; episodes: string; similar: string; episode: (n: number) => string; playNotLoaded: string }
  rows: { myList: string; newIn: (library: string) => string; because: (title: string) => string; top: (kind: 'movie' | 'series') => string }
  browse: { added: string; rated: string; empty: string; listEmpty: string; listEmptyHint: string }
  search: { hint: string; nothingHint: string }
  player: { loading: string; limitFailed: string; tryConverted: string; nextEpisode: string; close: string; startsIn: (seconds: number) => string }
  settings: {
    title: string
    signedInOn: (server: string) => string
    playback: string
    audioLanguage: string
    audioLanguageHint: string
    subtitles: string
    subtitlesHint: string
    subtitleModes: Record<'Default' | 'Smart' | 'Always' | 'OnlyForced' | 'None', string>
    subtitleLanguage: string
    subtitleLanguageHint: string
    asTheTitleHasIt: string
    autoplay: string
    autoplayHint: string
    skipIntros: string
    skipIntrosHint: string
    language: string
    languageHint: string
    account: string
    switchProfile: string
    switchProfileHint: string
    signOut: string
    on: string
    off: string
    saveFailed: string
    version: (version: string) => string
  }
  /** By the server's English name; a genre with no word here shows as the server names it. */
  genres: Record<string, string>
}

/** The languages offered for audio and subtitles, by the three-letter code Jellyfin keeps; the rest are chosen in Jellyfin itself. */
export const LANGUAGE_CODES = ['ger', 'eng', 'jpn', 'fre', 'spa', 'ita', 'kor', 'por', 'dut', 'pol', 'rus', 'tur', 'ara', 'chi', 'hin', 'swe', 'dan', 'nor', 'fin']

export const clientWords: Record<ProfileLanguage, ClientWords> = {
  en: {
    nav: { home: 'Home', shows: 'Shows', movies: 'Movies', myList: 'My list', search: 'Search', settings: 'Settings' },
    signIn: {
      serverTitle: 'Your Jellyfin server',
      serverLead: 'ZonTV plays from a Jellyfin server of your own. Enter its address, as you open it in a browser.',
      server: 'Address',
      serverExample: '192.168.1.20:8096',
      next: 'Continue',
      insecure: 'That address isn’t encrypted. Outside your home network, use one that starts with https.',
      noServer: 'No Jellyfin server answers there. Check the address, and that the server is on.',
      title: 'Sign in',
      codeSteps: ['Open Jellyfin where you’re signed in, on a phone or computer.', 'Open your profile and choose Quick Connect.', 'Enter this code.'],
      waiting: 'Waiting for approval',
      codeDisabled: 'Quick Connect is turned off on this server. Sign in with your password instead.',
      codeExpired: 'The code expired.',
      newCode: 'New code',
      withPassword: 'Sign in with a password',
      otherServer: 'Another server',
      username: 'Name',
      password: 'Password',
      submit: 'Sign in',
      wrongPassword: 'That name and password don’t match.',
      unreachable: 'The server can’t be reached. Check the connection.',
      ended: 'You’ve been signed out. Sign in again to go on.',
      backToProfiles: 'Back to profiles',
    },
    profiles: {
      title: 'Who’s watching?',
      add: 'Add profile',
      pin: (name) => `PIN for ${name}`,
      wrongPin: 'That PIN doesn’t match. Try again.',
      admin: 'An admin’s profile asks for its sign-in every time.',
      notOpened: 'This profile couldn’t be opened. Check the connection and try again.',
      erase: 'Delete',
    },
    title: { startOver: 'Start over', moreInfo: 'More info', episodes: 'Episodes', similar: 'More like this', episode: (n) => `Episode ${n}`, playNotLoaded: 'The episode to play didn’t load' },
    rows: { myList: 'My list', newIn: (library) => `New in ${library}`, because: (title) => `Because you watched ${title}`, top: (kind) => `Top 10 ${kind === 'movie' ? 'movies' : 'shows'}` },
    browse: { added: 'Recently added', rated: 'Top rated', empty: 'Nothing here yet', listEmpty: 'Nothing saved yet', listEmptyHint: 'Use My list on any title to keep it here. It’s the same list as your Jellyfin favourites.' },
    search: { hint: 'A name, a studio, or what it’s about.', nothingHint: 'Check the spelling, or try the original title.' },
    player: {
      loading: 'Loading',
      limitFailed: 'This is more than your connection or your account’s limit allows right now.',
      tryConverted: 'Play a converted version',
      nextEpisode: 'Next episode',
      close: 'Close',
      startsIn: (seconds) => `Starts in ${seconds} s`,
    },
    settings: {
      title: 'Settings',
      signedInOn: (server) => `Signed in on ${server}`,
      playback: 'Playback',
      audioLanguage: 'Audio language',
      audioLanguageHint: 'Titles play in this language where they have it.',
      subtitles: 'Subtitles',
      subtitlesHint: 'When subtitles show by themselves. The player’s menu changes it for one title.',
      subtitleModes: { Default: 'As the file marks them', Smart: 'When the audio is in another language', Always: 'Always', OnlyForced: 'Only forced ones (signs, foreign lines)', None: 'Off' },
      subtitleLanguage: 'Subtitle language',
      subtitleLanguageHint: 'The subtitles chosen when subtitles show.',
      asTheTitleHasIt: 'As the title has it',
      autoplay: 'Play the next episode automatically',
      autoplayHint: 'Over the credits, after a ten-second countdown.',
      skipIntros: 'Skip intros automatically',
      skipIntrosHint: 'Where your server knows them. Jump back into one and it stays.',
      language: 'Language',
      languageHint: 'The language of ZonTV’s menus and buttons. Titles and descriptions come from your Jellyfin server.',
      account: 'Account',
      switchProfile: 'Switch profile',
      switchProfileHint: 'Another profile signed in here, or a new one.',
      signOut: 'Sign out',
      on: 'On',
      off: 'Off',
      saveFailed: 'That didn’t save. Check the connection and try again.',
      version: (version) => `ZonTV ${version}`,
    },
    genres: {},
  },
  de: {
    nav: { home: 'Startseite', shows: 'Serien', movies: 'Filme', myList: 'Meine Liste', search: 'Suche', settings: 'Einstellungen' },
    signIn: {
      serverTitle: 'Dein Jellyfin-Server',
      serverLead: 'ZonTV spielt von deinem eigenen Jellyfin-Server. Gib seine Adresse ein, wie du ihn im Browser öffnest.',
      server: 'Adresse',
      serverExample: '192.168.1.20:8096',
      next: 'Weiter',
      insecure: 'Diese Adresse ist nicht verschlüsselt. Außerhalb deines Heimnetzes brauchst du eine mit https.',
      noServer: 'Dort antwortet kein Jellyfin-Server. Prüf die Adresse und ob der Server läuft.',
      title: 'Anmelden',
      codeSteps: ['Öffne Jellyfin, wo du angemeldet bist, auf dem Handy oder Computer.', 'Öffne dein Profil und wähle Quick Connect.', 'Gib diesen Code ein.'],
      waiting: 'Warte auf Bestätigung',
      codeDisabled: 'Quick Connect ist auf diesem Server ausgeschaltet. Melde dich stattdessen mit deinem Passwort an.',
      codeExpired: 'Der Code ist abgelaufen.',
      newCode: 'Neuer Code',
      withPassword: 'Mit Passwort anmelden',
      otherServer: 'Anderer Server',
      username: 'Name',
      password: 'Passwort',
      submit: 'Anmelden',
      wrongPassword: 'Name und Passwort passen nicht zusammen.',
      unreachable: 'Der Server ist nicht erreichbar. Prüf die Verbindung.',
      ended: 'Du wurdest abgemeldet. Melde dich wieder an, um weiterzumachen.',
      backToProfiles: 'Zurück zu den Profilen',
    },
    profiles: {
      title: 'Wer schaut?',
      add: 'Profil hinzufügen',
      pin: (name) => `PIN für ${name}`,
      wrongPin: 'Die PIN stimmt nicht. Versuch es noch einmal.',
      admin: 'Ein Admin-Profil fragt jedes Mal nach seiner Anmeldung.',
      notOpened: 'Dieses Profil ließ sich nicht öffnen. Prüf die Verbindung und versuch es noch einmal.',
      erase: 'Löschen',
    },
    title: { startOver: 'Von vorn', moreInfo: 'Weitere Infos', episodes: 'Folgen', similar: 'Ähnliche Titel', episode: (n) => `Folge ${n}`, playNotLoaded: 'Die Folge zum Abspielen wurde nicht geladen' },
    rows: { myList: 'Meine Liste', newIn: (library) => `Neu in ${library}`, because: (title) => `Weil du ${title} geschaut hast`, top: (kind) => `Top 10 ${kind === 'movie' ? 'Filme' : 'Serien'}` },
    browse: { added: 'Neu hinzugefügt', rated: 'Am besten bewertet', empty: 'Hier ist noch nichts', listEmpty: 'Noch nichts gespeichert', listEmptyHint: 'Mit „Meine Liste“ bei einem Titel landet er hier. Es ist dieselbe Liste wie deine Favoriten in Jellyfin.' },
    search: { hint: 'Ein Name, ein Studio oder worum es geht.', nothingHint: 'Prüf die Schreibweise oder versuch den Originaltitel.' },
    player: {
      loading: 'Lädt',
      limitFailed: 'Das ist mehr, als deine Verbindung oder dein Konto gerade erlaubt.',
      tryConverted: 'Umgewandelte Fassung abspielen',
      nextEpisode: 'Nächste Folge',
      close: 'Schließen',
      startsIn: (seconds) => `Startet in ${seconds} s`,
    },
    settings: {
      title: 'Einstellungen',
      signedInOn: (server) => `Angemeldet auf ${server}`,
      playback: 'Wiedergabe',
      audioLanguage: 'Audiosprache',
      audioLanguageHint: 'Titel laufen in dieser Sprache, wo es sie gibt.',
      subtitles: 'Untertitel',
      subtitlesHint: 'Wann Untertitel von selbst erscheinen. Im Menü des Players änderst du es für einen Titel.',
      subtitleModes: { Default: 'Wie in der Datei markiert', Smart: 'Wenn der Ton eine andere Sprache hat', Always: 'Immer', OnlyForced: 'Nur Einblendungen (Schilder, fremdsprachige Stellen)', None: 'Aus' },
      subtitleLanguage: 'Untertitelsprache',
      subtitleLanguageHint: 'Die Untertitel, die gewählt werden, wenn Untertitel erscheinen.',
      asTheTitleHasIt: 'Wie im Titel vorgesehen',
      autoplay: 'Nächste Folge automatisch abspielen',
      autoplayHint: 'Über dem Abspann, nach zehn Sekunden Countdown.',
      skipIntros: 'Intros automatisch überspringen',
      skipIntrosHint: 'Wo dein Server sie kennt. Springst du in eins zurück, bleibt es.',
      language: 'Sprache',
      languageHint: 'Die Sprache der Menüs und Schaltflächen von ZonTV. Titel und Beschreibungen kommen von deinem Jellyfin-Server.',
      account: 'Konto',
      switchProfile: 'Profil wechseln',
      switchProfileHint: 'Ein anderes hier angemeldetes Profil oder ein neues.',
      signOut: 'Abmelden',
      on: 'An',
      off: 'Aus',
      saveFailed: 'Das wurde nicht gespeichert. Prüf die Verbindung und versuch es noch einmal.',
      version: (version) => `ZonTV ${version}`,
    },
    genres: {
      Adventure: 'Abenteuer',
      'Action & Adventure': 'Action & Abenteuer',
      Biography: 'Biografie',
      Comedy: 'Komödie',
      Crime: 'Krimi',
      Documentary: 'Dokumentarfilm',
      Family: 'Familie',
      History: 'Historie',
      Kids: 'Kinder',
      Music: 'Musik',
      News: 'Nachrichten',
      Psychological: 'Psychologisch',
      Romance: 'Romantik',
      'Science Fiction': 'Science-Fiction',
      Sports: 'Sport',
      Supernatural: 'Übernatürlich',
      Suspense: 'Spannung',
      'TV Movie': 'TV-Film',
      War: 'Krieg',
    },
  },
}
