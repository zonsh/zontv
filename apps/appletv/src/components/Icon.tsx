import { icons } from 'licht-icons'
import Svg, { Path } from 'react-native-svg'
import { colors } from '../theme'

export type IconName = keyof typeof icons

/** Licht's icons are filled paths in a 24-unit box: read out of their SVG once each. */
const read = new Map<IconName, string[]>()
function paths(name: IconName): string[] {
  let d = read.get(name)
  if (!d) read.set(name, (d = [...icons[name].matchAll(/<path d="([^"]+)"/g)].map((m) => m[1] ?? '')))
  return d
}

/** Each shape is drawn as its outer line and then its inner one: the outer ones alone fill it. */
const outline = (d: string) =>
  d
    .split(/(?<=Z)/)
    .filter((_, i) => i % 2 === 0)
    .join('')

/** `solid`: filled, for the few that are a sign rather than a drawing (play and pause, a score's star). */
export function Icon({ name, size = 30, color = colors.foreground, solid }: { name: IconName; size?: number; color?: string; solid?: boolean }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      {paths(name).map((d) => (
        <Path key={d} d={solid ? outline(d) : d} fill={color} />
      ))}
    </Svg>
  )
}

/** ZonTV's mark, as the web's TvLogo: the crescent cut into four bands, each slid sideways. */
const BANDS: [number, string][] = [
  [0.7, 'M26.334 9.9A12 12 0 0 0 16.207 4.002A9.312 9.312 0 0 1 24 9.9L26.334 9.9Z'],
  [0.7, 'M10.185 5.503A12 12 0 0 0 5.666 9.9L6.639 9.9A9.312 9.312 0 0 1 10.185 5.503Z'],
  [-0.9, 'M26.954 11.1A12 12 0 0 1 27.949 14.9L24.488 14.9A9.312 9.312 0 0 0 24.375 11.1L26.954 11.1Z'],
  [-0.9, 'M4.051 14.9A12 12 0 0 1 5.046 11.1L6.264 11.1A9.312 9.312 0 0 0 6.151 14.9L4.051 14.9Z'],
  [0.9, 'M28 16.1A12 12 0 0 1 27.349 19.9L21.86 19.9A9.312 9.312 0 0 0 24.192 16.1L28 16.1Z'],
  [0.9, 'M4.651 19.9A12 12 0 0 1 4 16.1L6.448 16.1A9.312 9.312 0 0 0 8.779 19.9L4.651 19.9Z'],
  [-0.3, 'M26.862 21.1A12 12 0 0 1 5.138 21.1L10.277 21.1A9.312 9.312 0 0 0 20.362 21.1L26.862 21.1Z'],
]
export function Mark({ size = 40 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="3 3 26 26">
      {BANDS.map(([slide, d]) => (
        <Path key={d} d={d} fill={colors.foreground} transform={`translate(${slide} 0)`} />
      ))}
    </Svg>
  )
}
