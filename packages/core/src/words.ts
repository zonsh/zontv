import type { Segment } from './shapes'

/**
 * The words core's functions need, each as narrow as it can be: a client's whole catalog meets
 * them (the web's `Messages`, the app's `Words`), and core never imports either. The words
 * themselves are core's too (coreWords.ts), spread into both catalogs. Add a word here where a
 * core function says it, or where both clients say the same thing about what core owns
 * (SharedWords), and to coreWords in both languages.
 */

/** Episode and season names. */
export interface EpisodeWords {
  title: {
    /** "S1:E3" ("S1:F3" in German). */
    episodeCode: (season: number, episode: number) => string
    /** A special's code instead of "S0:E2": "Special 2". */
    specialCode: (episode: number) => string
    /** "Season 3". */
    seasonNumber: (n: number) => string
    /** Season 0's name. */
    specials: string
  }
}

/** Lengths of time. */
export interface DurationWords {
  title: {
    /** "182 min." */
    runtime: (minutes: number) => string
    /** "12 min. left" */
    minutesLeft: (minutes: number) => string
  }
}

/** The Play button (playLabel): plain, or saying which episode it starts. */
export interface PlayWords {
  title: {
    play: string
    resume: string
    /** "Play S2:E5", with an episode code. */
    playEpisode: (code: string) => string
    /** "Resume S2:E5". */
    resumeEpisode: (code: string) => string
  }
}

/** A title's facts line (titleFacts), beside its runtime and rating. */
export interface FactWords {
  /** BCP 47, for Intl. */
  locale: string
  title: {
    /** "1 season", "2 seasons". */
    seasons: (n: number) => string
  }
}

/** Numbers in the viewer's language. */
export interface NumberWords {
  /** BCP 47, for Intl. */
  locale: string
  player: { bitrate: (megabits: string) => string }
}

/**
 * A failed sign-in (signInWords): a sign-in the server turned away (signInProblem: refused), and
 * how many wrong passwords are left before the lockout. Each form says a wrong password and an
 * unreachable server its own way; a sign-in the server failed is errors.other.
 */
export interface SignInWords {
  signIn: { refused: string; triesLeft: (tries: number) => string }
}

/** "1 season", "2 seasons": the count, then the word for it. For languages with one plural form. */
export const count = (n: number, one: string, other: string) => `${n} ${n === 1 ? one : other}`

/** What a failed request means, said to the viewer. */
export interface ErrorWords {
  errors: {
    signedOut: string
    unreachable: (server: string) => string
    theServer: string
    notFound: string
    forbidden: string
    other: string
    /** The device has no network: what's on screen stays, and ZonTV goes on once it's back. */
    offline: string
    /** Retry, beside any failure: the players' Retry too (playerControls.retry). */
    retry: string
  }
}

/**
 * What both clients show about things core decides, though no core function says it: written
 * once, so the web and the phone can't drift apart (they had, on the unreachable notice).
 */
export interface SharedWords {
  /** The notice's title when the device is offline, or online but the server doesn't answer. */
  connection: { offline: string; unreachable: string }
  title: {
    /** A title page whose title failed to load. */
    notLoaded: string
    /** A show with no episode to play. */
    noEpisodes: string
    /** "42% watched", for a card's progress. */
    percentWatched: (percent: number) => string
    /** Under an overview cut short, and to cut it again. */
    showMore: string
    showLess: string
    /** A title or episode seen to the end. */
    watched: string
    /** The spoken name of titleFacts' score. */
    rating: string
    /** The season picker's name. */
    season: string
  }
  /** Core's Continue watching row (continueWatching.ts), by its name. */
  rows: { continueWatching: string }
  /** Core's search (searchResults), as both clients report it. */
  search: {
    /** "3 results", for the count. */
    found: (n: number) => string
    /**
     * "3 results for “one punch”", for a screen reader as results settle: with the term, so a
     * refined search that finds as many is said too (a live region speaks only what changed).
     */
    foundFor: (n: number, term: string) => string
    /** A search with no hits, quoting what was typed. */
    nothing: (term: string) => string
  }
  player: {
    /** The Skip button over each of the server's segments (segments.ts): a new kind is a type error here. */
    skip: Record<Segment['kind'], string>
    /** The next episode's card, and its question when a play waits after a few episodes untouched (unattended.ts). */
    upNext: string
    playNow: string
    stillWatching: string
    /** "Up next: S1:E2 Title". */
    nextTitle: (title: string) => string
    /** A play that couldn't start, for a reason with no words of its own (describeProblem's `other`). */
    cannotPlay: string
    /** A stream that broke off after it had played, or that the network failed: the title itself is fine. */
    streamStopped: string
  }
}

/**
 * The player's controls, as both design systems' players name them (zon/ui's VideoPlayerMessages,
 * zon/ui native's PlayerLabels): the keys they share, written once. Each client spreads them into
 * its player's words and adds only its own design system's extra keys.
 */
export interface PlayerControlWords {
  playerControls: {
    play: string
    pause: string
    playAgain: string
    back: string
    /** "Back 10 seconds". */
    skipBack: (seconds: number) => string
    skipForward: (seconds: number) => string
    /** The scrubber's name. */
    seek: string
    /** A length as a screen reader says it: "1 hour 5 seconds", leaving out what's zero. */
    duration: (seconds: number) => string
    /** The scrubber's value, from two `duration`s: "4 minutes of 24 minutes". */
    position: (time: string, total: string) => string
    subtitles: string
    subtitlesOff: string
    audio: string
    audioAndSubtitles: string
    speed: string
    normalSpeed: string
    /** "1.5×". */
    rate: (rate: number) => string
    pictureInPicture: string
    fullScreen: string
    exitFullScreen: string
    loading: string
    error: string
    retry: string
    /** What a double tap or an arrow key jumped: "+10 s". */
    jumped: (seconds: number) => string
    volume: string
  }
}
