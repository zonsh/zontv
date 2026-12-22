import { Text, type TextProps, type TextStyle } from 'react-native'
import { colors, fonts } from '../theme'

/** `grows`: how far each follows the reader's text size; a headline past that would leave no room for the page. */
const VARIANTS = {
  display: { grows: 1.35, style: { fontFamily: fonts.heading, fontSize: 38, lineHeight: 43, letterSpacing: -0.6 } },
  heading: { grows: 1.4, style: { fontFamily: fonts.heading, fontSize: 28, lineHeight: 34, letterSpacing: -0.4 } },
  row: { grows: 1.5, style: { fontFamily: fonts.medium, fontSize: 19, lineHeight: 25, letterSpacing: -0.1 } },
  title: { grows: 1.7, style: { fontFamily: fonts.medium, fontSize: 16, lineHeight: 21 } },
  body: { grows: 2, style: { fontFamily: fonts.regular, fontSize: 16, lineHeight: 23 } },
  label: { grows: 1.6, style: { fontFamily: fonts.medium, fontSize: 16, lineHeight: 21 } },
  small: { grows: 1.8, style: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 19 } },
} satisfies Record<string, { grows: number; style: TextStyle }>

export type Variant = keyof typeof VARIANTS

/** Text in the app's type, following the reader's size. Never inside something that scales: it would hop as it settles. */
export function Txt({ variant = 'body', color = colors.foreground, style, ...props }: TextProps & { variant?: Variant; color?: string }) {
  const { grows, style: type } = VARIANTS[variant]
  return <Text maxFontSizeMultiplier={grows} accessibilityRole={variant === 'display' || variant === 'heading' || variant === 'row' ? 'header' : undefined} {...props} style={[type, { color, includeFontPadding: false }, style]} />
}
