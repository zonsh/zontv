import { useQuery } from '@tanstack/react-query'
import { canonicalGenre, genresOptions, type Genre } from '@zontv/core'
import { viewer } from './session'

export { canonicalGenre, type Genre }

/** Genres with counts (core's, shared with the server). */
export function useGenres({ enabled = true }: { enabled?: boolean } = {}) {
  return useQuery({ ...genresOptions(viewer), enabled })
}

/** The raw names to send to the server for a canonical genre. */
export function genreVariants(genres: Genre[] | undefined, name: string): string[] {
  return genres?.find((g) => g.name === name)?.variants ?? [name]
}
