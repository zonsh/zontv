import { Text, type TextProps, type TextStyle } from 'react-native'
import { colors, fonts } from '../theme'

/** The sizes read from a sofa, as the web's TV layout has them. */
const VARIANTS = {
  display: { fontFamily: fonts.heading, fontSize: 76, lineHeight: 86 },
  heading: { fontFamily: fonts.heading, fontSize: 56, lineHeight: 66 },
  row: { fontFamily: fonts.medium, fontSize: 29, lineHeight: 36 },
  title: { fontFamily: fonts.medium, fontSize: 26, lineHeight: 34 },
  body: { fontFamily: fonts.regular, fontSize: 25, lineHeight: 35 },
  label: { fontFamily: fonts.medium, fontSize: 25, lineHeight: 32 },
  small: { fontFamily: fonts.regular, fontSize: 21, lineHeight: 29 },
} satisfies Record<string, TextStyle>

export type Variant = keyof typeof VARIANTS

/** Text in the app's type. Never put it inside something that scales: it would hop as it settles. */
export function Txt({ variant = 'body', color = colors.foreground, style, ...props }: TextProps & { variant?: Variant; color?: string }) {
  // The size is the app's own: tvOS's larger text would run out of the capsule and the cards.
  return <Text allowFontScaling={false} {...props} style={[VARIANTS[variant], { color }, style]} />
}
