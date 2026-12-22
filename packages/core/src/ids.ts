/**
 * The server's data types leave every id optional, though a title, stream or profile it sends
 * always has one. These say so once, with a clear message should one ever be missing, instead of
 * a `!` at each use.
 */
export function idOf(thing: { Id?: string | null }): string {
  if (!thing.Id) throw new Error('The server sent something without an id')
  return thing.Id
}

/** A media stream's place in its file. */
export function streamIndex(stream: { Index?: number | null }): number {
  if (stream.Index == null) throw new Error('The server sent a stream without an index')
  return stream.Index
}

/**
 * Which page a title opens: its own, or for an episode its show's, open at the episode's season,
 * so a Continue watching card or a search hit for one opens the show, not a page for the episode
 * alone. Each client turns it into its own route (the web's detailsPath, the app's titleRoute).
 */
export function titlePage(item: { Id?: string | null; Type?: string | null; SeriesId?: string | null; SeasonId?: string | null }): { id: string; season?: string } {
  if (item.Type !== 'Episode' || !item.SeriesId) return { id: idOf(item) }
  return item.SeasonId ? { id: item.SeriesId, season: item.SeasonId } : { id: item.SeriesId }
}
