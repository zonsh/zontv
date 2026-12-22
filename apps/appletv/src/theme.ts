import { Easing } from 'react-native-reanimated'

/**
 * The TV layout's measures, as the web's (apps/web/src/tv): tvOS lays every app out on 1920 by
 * 1080 points, whatever the screen, so its pixels are these points.
 */
export const SCREEN = { width: 1920, height: 1080 }
/** Clear of the screen's edges, which some TVs cut: Apple's own safe area is 80 and 60. */
export const GUTTER = 80
export const EDGE = 60

export const colors = {
  background: '#000000',
  foreground: '#f5f5f4',
  soft: 'rgba(245,245,244,0.78)',
  muted: 'rgba(245,245,244,0.55)',
  glass: 'rgba(255,255,255,0.14)',
  sheet: 'rgba(255,255,255,0.06)',
  line: 'rgba(255,255,255,0.08)',
  card: '#1c1c1e',
  star: '#f2b84b',
  bad: '#ff8a80',
}

export const fonts = { heading: 'LichtSerif-Light', regular: 'LichtSans-Regular', medium: 'LichtSans-Medium' }

/** Every corner on a card. */
export const RADIUS = 16

/** One deliberate glide per press: quick off the mark, settling softly, never bouncing. */
export const GLIDE = { duration: 440, easing: Easing.bezier(0.22, 0.8, 0.24, 1) }
export const QUICK = { duration: 220, easing: Easing.out(Easing.cubic) }

/**
 * As good as unseen, yet the focus engine still goes there: a view at opacity 0 is no place for
 * the focus, and Up from a row must reach the row or the buttons that have faded out above it.
 */
export const UNSEEN = 0.011
