import type { Problem } from './server.ts'

/** The app's own words; apps/macos says the same (its Localizable.xcstrings). */
const en = {
  welcome: 'Where is your ZonTV?',
  welcomeLead: 'It runs on a server of your own, beside Jellyfin.',
  address: 'Server address',
  addressHint: 'The address you open ZonTV with in a browser.',
  connect: 'Connect',
  looking: 'Looking for the server',
  loading: 'Loading',
  server: 'Server',
  elsewhere: 'Language, playback and profiles are in ZonTV’s own settings, under your picture at the top right.',
  close: 'Close',
  retry: 'Try again',
  change: 'Change server …',
  again: (server: string) => `${server} is tried again every few seconds.`,
  crashed: ['The page stopped working.', 'It stopped several times in a row, so it wasn’t started again.'],
  problem: (p: Problem): [string, string] => {
    switch (p.is) {
      case 'address':
        return [p.why === 'EMPTY' ? 'Enter your server’s address.' : 'This isn’t an address.', p.why === 'LOGIN' ? 'Leave the name and password out of it. You sign in once ZonTV is open.' : 'For example tv.example.com, or 192.168.1.20:3019 at home.']
      case 'plainHttp':
        return ['This address needs https.', `Your password would travel unprotected to ${p.host}. Plain http works only at home.`]
      case 'offline':
        return ['This computer is offline.', 'Connect it to a network, then try again.']
      case 'unknownHost':
        return ['There is no such server.', `Nothing is found under ${p.host}. Check the spelling.`]
      case 'noAnswer':
        return ['The server doesn’t answer.', `Nothing answers at ${p.host}. Check that the server runs, and the number after the colon (the port).`]
      case 'certificate':
        return ['The server’s certificate isn’t trusted.', `${p.host} can’t prove who it is, so nothing was sent to it.`]
      case 'status':
        return ['The server has a problem.', `It answered with error ${p.code}. ZonTV may not be running behind it.`]
      case 'jellyfin':
        return ['This is Jellyfin, not ZonTV.', 'ZonTV runs beside Jellyfin at an address of its own. Enter that one.']
      case 'somethingElse':
        return ['This isn’t a ZonTV server.', 'Something answers there, but it isn’t ZonTV. Check the address and the port.']
    }
  },
  menu: {
    back: 'Back',
    forward: 'Forward',
    reload: 'Reload',
    enterFullScreen: 'Full screen',
    leaveFullScreen: 'Leave full screen',
    zoomIn: 'Zoom in',
    zoomOut: 'Zoom out',
    zoomReset: 'Actual size',
    settings: 'Server …',
    undo: 'Undo',
    redo: 'Redo',
    cut: 'Cut',
    copy: 'Copy',
    paste: 'Paste',
    selectAll: 'Select all',
  },
  saved: (file: string) => `${file} is in your downloads.`,
  notSaved: (file: string) => `${file} couldn’t be saved.`,
}

const de: typeof en = {
  welcome: 'Wo ist dein ZonTV?',
  welcomeLead: 'Es läuft auf deinem eigenen Server, neben Jellyfin.',
  address: 'Adresse des Servers',
  addressHint: 'Die Adresse, unter der du ZonTV im Browser öffnest.',
  connect: 'Verbinden',
  looking: 'Der Server wird gesucht',
  loading: 'Wird geladen',
  server: 'Server',
  elsewhere: 'Sprache, Wiedergabe und Profile stehen in den Einstellungen von ZonTV selbst, unter deinem Bild oben rechts.',
  close: 'Schließen',
  retry: 'Noch einmal',
  change: 'Server ändern …',
  again: (server) => `${server} wird alle paar Sekunden erneut versucht.`,
  crashed: ['Die Seite funktioniert nicht mehr.', 'Sie ist mehrmals hintereinander abgestürzt und wurde deshalb nicht neu gestartet.'],
  problem: (p) => {
    switch (p.is) {
      case 'address':
        return [p.why === 'EMPTY' ? 'Gib die Adresse deines Servers ein.' : 'Das ist keine Adresse.', p.why === 'LOGIN' ? 'Lass Name und Passwort darin weg. Du meldest dich an, sobald ZonTV offen ist.' : 'Zum Beispiel tv.example.com, oder zu Hause 192.168.1.20:3019.']
      case 'plainHttp':
        return ['Diese Adresse braucht https.', `Dein Passwort ginge ungeschützt an ${p.host}. Einfaches http geht nur zu Hause.`]
      case 'offline':
        return ['Dieser Computer ist offline.', 'Verbinde ihn mit einem Netzwerk und versuch es noch einmal.']
      case 'unknownHost':
        return ['Diesen Server gibt es nicht.', `Unter ${p.host} ist nichts zu finden. Prüf die Schreibweise.`]
      case 'noAnswer':
        return ['Der Server antwortet nicht.', `Unter ${p.host} antwortet nichts. Prüf, ob der Server läuft, und die Zahl nach dem Doppelpunkt (den Port).`]
      case 'certificate':
        return ['Dem Zertifikat des Servers wird nicht vertraut.', `${p.host} kann sich nicht ausweisen, deshalb wurde nichts dorthin gesendet.`]
      case 'status':
        return ['Der Server hat ein Problem.', `Er hat mit Fehler ${p.code} geantwortet. Vielleicht läuft ZonTV dahinter gerade nicht.`]
      case 'jellyfin':
        return ['Das ist Jellyfin, nicht ZonTV.', 'ZonTV läuft neben Jellyfin unter einer eigenen Adresse. Gib diese ein.']
      case 'somethingElse':
        return ['Das ist kein ZonTV-Server.', 'Dort antwortet etwas, aber nicht ZonTV. Prüf die Adresse und den Port.']
    }
  },
  menu: {
    back: 'Zurück',
    forward: 'Vorwärts',
    reload: 'Neu laden',
    enterFullScreen: 'Vollbild',
    leaveFullScreen: 'Vollbild verlassen',
    zoomIn: 'Vergrößern',
    zoomOut: 'Verkleinern',
    zoomReset: 'Originalgröße',
    settings: 'Server …',
    undo: 'Rückgängig',
    redo: 'Wiederholen',
    cut: 'Ausschneiden',
    copy: 'Kopieren',
    paste: 'Einfügen',
    selectAll: 'Alles auswählen',
  },
  saved: (file) => `${file} liegt in deinen Downloads.`,
  notSaved: (file) => `${file} konnte nicht gespeichert werden.`,
}

export type Words = typeof en
export const words = (locale: string): Words => (/^de\b/i.test(locale) ? de : en)
