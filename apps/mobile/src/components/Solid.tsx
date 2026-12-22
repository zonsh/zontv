import { iconPaths } from '@zonsh/ui-native'
import Svg, { Path } from 'react-native-svg'
import { colors } from '../theme'

/** Licht draws each shape as its outer line and then its inner one: the outer ones alone fill it. */
const outline = (d: string) =>
  d
    .split(/(?<=Z)/)
    .filter((_, i) => i % 2 === 0)
    .join('')

/** An icon filled in, for the few that are a sign rather than a drawing: Play, and a score's star. */
export function Solid({ name, size = 20, color = colors.foreground }: { name: 'play' | 'star'; size?: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      {iconPaths[name].map((d) => (
        <Path key={d} d={outline(d)} fill={color} />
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
export function Mark({ size = 28, color = colors.foreground }: { size?: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="3 3 26 26">
      {BANDS.map(([slide, d]) => (
        <Path key={d} d={d} fill={color} transform={`translate(${slide} 0)`} />
      ))}
    </Svg>
  )
}
