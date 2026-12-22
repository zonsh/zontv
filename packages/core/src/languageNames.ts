/**
 * What a language is called, in English and in German. A browser's Intl knows; Hermes, which runs
 * the phone and Apple TV apps, has no Intl.DisplayNames, and their menus said "eng" and "ger".
 * So the languages films come in are written out here, for where Intl can't say.
 */
const NAMES: Record<string, [en: string, de: string]> = {
  ar: ['Arabic', 'Arabisch'],
  bg: ['Bulgarian', 'Bulgarisch'],
  ca: ['Catalan', 'Katalanisch'],
  cs: ['Czech', 'Tschechisch'],
  da: ['Danish', 'Dänisch'],
  de: ['German', 'Deutsch'],
  el: ['Greek', 'Griechisch'],
  en: ['English', 'Englisch'],
  es: ['Spanish', 'Spanisch'],
  'es-419': ['Latin American Spanish', 'Spanisch (Lateinamerika)'],
  et: ['Estonian', 'Estnisch'],
  fa: ['Persian', 'Persisch'],
  fi: ['Finnish', 'Finnisch'],
  fr: ['French', 'Französisch'],
  he: ['Hebrew', 'Hebräisch'],
  hi: ['Hindi', 'Hindi'],
  hr: ['Croatian', 'Kroatisch'],
  hu: ['Hungarian', 'Ungarisch'],
  id: ['Indonesian', 'Indonesisch'],
  is: ['Icelandic', 'Isländisch'],
  it: ['Italian', 'Italienisch'],
  ja: ['Japanese', 'Japanisch'],
  ko: ['Korean', 'Koreanisch'],
  lt: ['Lithuanian', 'Litauisch'],
  lv: ['Latvian', 'Lettisch'],
  ms: ['Malay', 'Malaiisch'],
  nb: ['Norwegian Bokmål', 'Norwegisch (Bokmål)'],
  nl: ['Dutch', 'Niederländisch'],
  no: ['Norwegian', 'Norwegisch'],
  pl: ['Polish', 'Polnisch'],
  pt: ['Portuguese', 'Portugiesisch'],
  'pt-BR': ['Brazilian Portuguese', 'Brasilianisches Portugiesisch'],
  ro: ['Romanian', 'Rumänisch'],
  ru: ['Russian', 'Russisch'],
  sk: ['Slovak', 'Slowakisch'],
  sl: ['Slovenian', 'Slowenisch'],
  sr: ['Serbian', 'Serbisch'],
  sv: ['Swedish', 'Schwedisch'],
  ta: ['Tamil', 'Tamil'],
  te: ['Telugu', 'Telugu'],
  th: ['Thai', 'Thailändisch'],
  tr: ['Turkish', 'Türkisch'],
  uk: ['Ukrainian', 'Ukrainisch'],
  vi: ['Vietnamese', 'Vietnamesisch'],
  zh: ['Chinese', 'Chinesisch'],
}

/** A language (BCP 47) in the interface's own; undefined where neither Intl nor the list has it. */
export function languageDisplayName(locale: string, tag: string): string | undefined {
  try {
    const name = new Intl.DisplayNames([locale], { type: 'language' }).of(tag)
    // A code Intl doesn't know it hands back as it is.
    if (name && name.toLowerCase() !== tag.toLowerCase()) return name
  } catch {
    // No DisplayNames here, or no such tag.
  }
  return NAMES[tag]?.[locale.startsWith('de') ? 1 : 0]
}
