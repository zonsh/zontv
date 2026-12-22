import type { DesignInput } from '@zonsh/ui-native'
import { softDesignSpec } from '@zonsh/ui-native'
import { Easing } from 'react-native-reanimated'

/** The look, as the web's and the TV's: black, large artwork, glass capsules, one white thing at a time. */
export const colors = {
  background: '#000000',
  foreground: '#f5f5f4',
  soft: 'rgba(245,245,244,0.78)',
  muted: 'rgba(245,245,244,0.6)',
  /** A quiet control's ground, and a pressed one's. */
  glass: 'rgba(255,255,255,0.14)',
  glassPressed: 'rgba(255,255,255,0.24)',
  sheet: 'rgba(255,255,255,0.07)',
  line: 'rgba(255,255,255,0.1)',
  card: '#1c1c1e',
  /** Glass where the system has none of its own (Android). */
  solidGlass: 'rgba(30,30,33,0.95)',
  star: '#f2b84b',
  bad: '#ff8a80',
}

export const fonts = { heading: 'LichtSerif-Light', regular: 'LichtSans-Regular', medium: 'LichtSans-Medium' }

/** A card's corner; a small picture's in a list. */
export const RADIUS = 12

/** The highlight's glide: quick off the mark, settling softly, hardly over its place. */
export const SPRING = { damping: 27, stiffness: 340, mass: 0.9 }
export const QUICK = { duration: 220, easing: Easing.out(Easing.cubic) }

/** zon/ui native's parts (sheets, dialogs, the player's menu) as flat and round as the rest. */
export const DESIGN: DesignInput = { ...softDesignSpec, name: 'zontv', label: 'ZonTV' }

/**
 * Black coming in over a picture, eased at both ends: a straight fade shows where it begins, as a
 * line across a bright one. `from` and `to`: where it starts and where it's done, in percent.
 */
export function fade(direction: 'to bottom' | 'to top' | 'to left', from: number, to: number, strength = 1): string {
  const steps = [0, 0.07, 0.22, 0.46, 0.7, 0.88, 0.97, 1]
  const stops = steps.map((alpha, i) => `rgba(0,0,0,${(alpha * strength).toFixed(3)}) ${(from + ((to - from) * i) / (steps.length - 1)).toFixed(1)}%`)
  return `linear-gradient(${direction}, ${stops.join(', ')})`
}
