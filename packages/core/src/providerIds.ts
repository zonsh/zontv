/**
 * An id typed by hand: `tt…` is IMDb's, a bare number TMDB's, and `tvdb:…`, `anilist:…` or another
 * source's name before a colon is that source's.
 */
export function providerIds(id: string | undefined): Record<string, string> {
  const typed = id?.trim()
  if (!typed) return {}
  if (/^tt\d+$/i.test(typed)) return { Imdb: typed.toLowerCase() }
  const named = /^([a-z]+)\s*:\s*(\S+)$/i.exec(typed)
  if (!named) return { Tmdb: typed }
  const source = named[1]!.toLowerCase()
  const known: Record<string, string> = { tmdb: 'Tmdb', imdb: 'Imdb', tvdb: 'Tvdb', anilist: 'AniList', anidb: 'AniDB', mal: 'Mal' }
  return { [known[source] ?? source]: named[2]! }
}
