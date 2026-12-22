import { Platform, useWindowDimensions } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

/** The menu's capsule: how tall, and how far under the clock it hangs where it's at the top. */
export const BAR = 62
const TOP_GAP = 10

/**
 * How the window is laid out, from its own size (an iPad's half screen is a phone's): `wide` has
 * the menu along the top and pages that use the width, as the TV and the web; everything else has
 * the menu under the thumb.
 */
export function useLayout() {
  const { width, height } = useWindowDimensions()
  const insets = useSafeAreaInsets()
  const wide = width >= 900 && height >= 600 && width > height
  const tablet = width >= 700 && height >= 600
  /** A phone on its side. */
  const short = height < 480
  const gutter = wide ? 48 : tablet ? 32 : 20
  const left = insets.left + gutter
  const right = insets.right + gutter
  // The capsule floats a little into the home indicator's zone, as the system's own bar does;
  // Android's three buttons keep theirs.
  const barBottom = Platform.OS === 'ios' ? Math.max(14, insets.bottom - 13) : insets.bottom + 10
  const barTop = insets.top + TOP_GAP
  return {
    width,
    height,
    insets,
    wide,
    tablet,
    short,
    gutter,
    left,
    right,
    /** Between the page's edges. */
    room: width - left - right,
    barTop,
    barBottom,
    /** Clear of the clock, and of the menu where it's at the top. */
    top: wide ? barTop + BAR + 18 : insets.top + (short ? 12 : 8),
    /** Clear of the menu where it's at the bottom. */
    bottom: wide ? insets.bottom + 32 : barBottom + BAR + 28,
  }
}
export type Layout = ReturnType<typeof useLayout>

/** A card's width in a row: a few and a peek of the next, so the row says it goes on. */
export function cardWidth(shape: 'poster' | 'landscape', { wide, tablet, width }: Layout): number {
  if (shape === 'poster') return wide ? 158 : tablet ? 148 : Math.min(128, Math.round((width - 20) / 3.3))
  return wide ? 286 : tablet ? 270 : Math.min(260, Math.round(width * 0.62))
}

/** How tall the picture on top of a page is: most of a phone's first screen, with the first row coming in under it. */
export function heroHeight({ width, height, wide, tablet, short }: Layout): number {
  if (short) return height * 0.92
  if (wide) return Math.min(height * 0.82, width * 0.6)
  if (tablet) return Math.min(height * 0.6, width * 0.85)
  return Math.min(height * 0.65, width * 1.45)
}

/** How much of a row a place takes, its number with it. */
export const rankedWidth = (width: number, rank: number) => width * (rank >= 10 ? 1.92 : 1.52)
