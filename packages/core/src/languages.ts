/**
 * Language codes. Jellyfin reports ISO 639-2 (`deu`, and the older `ger`); Intl, <track srclang>
 * and the remembered choices use BCP 47 (`de`).
 */

export const ISO_639_2: Record<string, string> = {
  eng: 'en', deu: 'de', ger: 'de', jpn: 'ja', fra: 'fr', fre: 'fr', spa: 'es', ita: 'it', kor: 'ko',
  zho: 'zh', chi: 'zh', rus: 'ru', por: 'pt', ara: 'ar', nld: 'nl', dut: 'nl', pol: 'pl', tur: 'tr',
  swe: 'sv', nor: 'no', dan: 'da', fin: 'fi', ces: 'cs', cze: 'cs', hun: 'hu', hin: 'hi', tha: 'th',
}

export function bcp47(code?: string | null): string {
  if (!code) return 'und'
  const lower = code.toLowerCase()
  return ISO_639_2[lower] ?? lower
}

/** Whether a code (any of the two kinds, or the English name some files carry) means German. */
export function isGerman(code: string | null | undefined): boolean {
  return bcp47(code) === 'de' || code?.toLowerCase() === 'german'
}
