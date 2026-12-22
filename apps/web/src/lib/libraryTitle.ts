import type { BaseItemDto } from '@jellyfin/sdk/lib/generated-client/models'

/** What a library holds, read from its type and the words of its name. */
export interface LibraryKind {
  kind: 'movies' | 'shows' | 'anime'
  /** A language its name gives (an ISO 639-1 code): "Filme English" holds films in English. */
  language?: string
}

/** Words that only say what the library's type says already. */
const KIND_WORDS = new Set(['filme', 'film', 'movies', 'movie', 'films', 'serien', 'serie', 'series', 'shows', 'show', 'tv', 'tvshows'])
const ANIME = new Set(['anime', 'animes'])
/** Language words in a library's name, in English and German. */
const LANGUAGE_WORDS: Record<string, string> = {
  english: 'en',
  englisch: 'en',
  german: 'de',
  deutsch: 'de',
  japanese: 'ja',
  japanisch: 'ja',
  french: 'fr',
  französisch: 'fr',
  spanish: 'es',
  spanisch: 'es',
  korean: 'ko',
  koreanisch: 'ko',
}

/**
 * A library's name is the admin's own label ("Filme English", "Anime Serien"), in whatever
 * language the admin wrote it. Where every word of it is a kind, "anime" or a language, the row
 * can say it in the viewer's language instead ("New films in English"); a name with anything else
 * in it is kept as it is (undefined).
 */
export function libraryKind(library: Pick<BaseItemDto, 'Name' | 'CollectionType'>): LibraryKind | undefined {
  const base = library.CollectionType === 'movies' ? 'movies' : library.CollectionType === 'tvshows' ? 'shows' : undefined
  if (!base) return undefined
  let anime = false
  let language: string | undefined
  for (const word of (library.Name ?? '').toLowerCase().split(/[\s\-_/()&+,]+/).filter(Boolean)) {
    if (KIND_WORDS.has(word)) continue
    if (ANIME.has(word)) anime = true
    else if (LANGUAGE_WORDS[word] && !language) language = LANGUAGE_WORDS[word]
    else return undefined
  }
  return { kind: anime ? 'anime' : base, language }
}

/** A language's name in the interface's language: "Englisch" for en, in German. */
export function languageName(code: string, locale: string): string {
  try {
    return new Intl.DisplayNames([locale], { type: 'language' }).of(code) ?? code
  } catch {
    return code
  }
}
