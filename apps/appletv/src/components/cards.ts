import { useMemo, useRef } from 'react'
import { useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated'
import { QUICK } from '../theme'

/** A card's shapes and measures, and what the cards of one row share of the focus. */

export type CardShape = 'landscape' | 'poster' | 'episode'

export const SIZES: Record<CardShape, { width: number; height: number }> = {
  landscape: { width: 320, height: 180 },
  poster: { width: 208, height: 312 },
  episode: { width: 380, height: 214 },
}
/** The words under an episode's still: its name and a line about it, all on screen under the seasons. */
export const EPISODE_WORDS = 102
/** Room above and below a row's cards for the one that lifts, and its shadow. */
export const ROOM = 34

/** How tall a row's cards are, with their room. */
export const rowHeight = (shape: CardShape) => SIZES[shape].height + (shape === 'episode' ? EPISODE_WORDS : 0) + 2 * ROOM

export interface RowFocus {
  /** 1 while a card of the row has the focus: the others step back. */
  dim: SharedValue<number>
  take: (id: string) => void
  leave: (id: string) => void
}

export function useRowFocus(): RowFocus {
  const dim = useSharedValue(0)
  const held = useRef<string>(undefined)
  return useMemo(
    () => ({
      dim,
      take: (id) => {
        held.current = id
        dim.set(withTiming(1, QUICK))
      },
      // Whichever comes first, one card's blur or the next one's focus: only a row the focus has
      // left lights up again.
      leave: (id) => {
        if (held.current !== id) return
        held.current = undefined
        dim.set(withTiming(0, QUICK))
      },
    }),
    [dim],
  )
}
