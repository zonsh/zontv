import type { Bad } from './address.ts'
import type { Why } from './check.ts'

/** The app's own words; as in apps/androidtv (res/values/strings.xml), but for what fetch can't tell apart. */
const en = {
  title: 'Where is your ZonTV?',
  lead: 'Enter the address you open ZonTV with in a browser. At home that is often a number and a port, such as 192.168.0.10:3019.',
  address: 'Address',
  connect: 'Connect',
  cancel: 'Cancel',
  looking: (at: string) => `Looking for ZonTV at ${at} …`,
  bad: {
    EMPTY: 'Enter an address first.',
    SCHEME: 'Only addresses with http:// or https:// work.',
    LOGIN: 'Leave the name and password out of the address. You sign in once ZonTV is open.',
    PORT: 'The port after the colon must be a number from 1 to 65535.',
    HOST: 'That isn’t an address. It looks like 192.168.0.10:3019 or tv.example.com.',
  } satisfies Record<Bad, string>,
  not: (why: Why, at: string, status = 0) =>
    ({
      HTTPS: `No secure connection to ${at}. Check the spelling. If the server only speaks plain http, put http:// in front of the address.`,
      UNREACHABLE: `Nothing answers at ${at}. Check the spelling and the port. Is the server on, and this TV in the same network?`,
      TIMEOUT: `${at} takes too long to answer. Is the server on, and this TV in the same network?`,
      REDIRECTS: `${at} sends on to an address without https. Enter the one ZonTV opens at in the end.`,
      STATUS: `${at} answers with an error (${status}). ZonTV may be starting or stopped there.`,
      NOT_ZONTV: `Something answers at ${at}, but it isn’t ZonTV. Is the port right?`,
      JELLYFIN: 'That is Jellyfin itself. ZonTV runs beside it, at an address or port of its own: enter that one.',
    })[why],
  away: 'ZonTV isn’t there right now',
  unreachable: (at: string) => `No answer from ${at}. The app keeps trying.`,
  status: (at: string, code: number) => `${at} answers with an error (${code}). The app keeps trying.`,
  certificate: (at: string) => `The certificate of ${at} isn’t valid, so the app doesn’t open it.`,
  moved: (from: string, to: string) => `${from} sends on to ${to}. The app stays with the address you gave it; change it if ZonTV has moved.`,
  retry: 'Try again',
  change: 'Change address',
  leave: 'Leave',
  reload: 'Reload ZonTV',
  back: 'Back',
}

const de: typeof en = {
  title: 'Wo läuft dein ZonTV?',
  lead: 'Gib die Adresse ein, unter der du ZonTV im Browser öffnest. Zu Hause ist das oft eine Zahl mit Port, etwa 192.168.0.10:3019.',
  address: 'Adresse',
  connect: 'Verbinden',
  cancel: 'Abbrechen',
  looking: (at) => `ZonTV wird unter ${at} gesucht …`,
  bad: {
    EMPTY: 'Gib zuerst eine Adresse ein.',
    SCHEME: 'Es gehen nur Adressen mit http:// oder https://.',
    LOGIN: 'Lass Name und Passwort in der Adresse weg. Du meldest dich an, sobald ZonTV offen ist.',
    PORT: 'Der Port nach dem Doppelpunkt muss eine Zahl von 1 bis 65535 sein.',
    HOST: 'Das ist keine Adresse. Sie sieht aus wie 192.168.0.10:3019 oder tv.example.com.',
  },
  not: (why, at, status = 0) =>
    ({
      HTTPS: `Keine sichere Verbindung zu ${at}. Prüfe die Schreibweise. Kann der Server nur einfaches http, setze http:// vor die Adresse.`,
      UNREACHABLE: `Unter ${at} antwortet nichts. Prüfe Schreibweise und Port. Ist der Server an und der Fernseher im selben Netz?`,
      TIMEOUT: `${at} braucht zu lange für eine Antwort. Ist der Server an und der Fernseher im selben Netz?`,
      REDIRECTS: `${at} leitet auf eine Adresse ohne https um. Gib die ein, unter der sich ZonTV am Ende öffnet.`,
      STATUS: `${at} antwortet mit einem Fehler (${status}). Vielleicht startet ZonTV dort gerade oder ist aus.`,
      NOT_ZONTV: `Unter ${at} antwortet etwas, aber nicht ZonTV. Stimmt der Port?`,
      JELLYFIN: 'Das ist Jellyfin selbst. ZonTV läuft daneben, unter einer eigenen Adresse oder einem eigenen Port: Gib die ein.',
    })[why],
  away: 'ZonTV ist gerade nicht da',
  unreachable: (at) => `Keine Antwort von ${at}. Die App versucht es weiter.`,
  status: (at, code) => `${at} antwortet mit einem Fehler (${code}). Die App versucht es weiter.`,
  certificate: (at) => `Das Zertifikat von ${at} ist nicht gültig, deshalb öffnet die App die Seite nicht.`,
  moved: (from, to) => `${from} leitet auf ${to} um. Die App bleibt bei deiner Adresse; ändere sie, falls ZonTV umgezogen ist.`,
  retry: 'Noch einmal versuchen',
  change: 'Adresse ändern',
  leave: 'Beenden',
  reload: 'ZonTV neu laden',
  back: 'Zurück',
}

function language(): string {
  try {
    return new Intl.DateTimeFormat().resolvedOptions().locale
  } catch {
    return 'en'
  }
}

export const t = /^de\b/i.test(language()) ? de : en
