import type { ReactNode } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated'
import { useRememberFocus, type Attach, type Host } from '../lib/focus'
import { colors, QUICK } from '../theme'
import { Icon } from './Icon'
import { Txt } from './Txt'

/** One line of a list (a setting, a choice, a track): its name, what's set, and a white ground under the focus. */
export function ListRow({
  label,
  value,
  on,
  chosen,
  chevron,
  preferred,
  disabled,
  onPress,
  onFocus,
  attachTo,
}: {
  label: string
  value?: string
  /** A switch's state. */
  on?: boolean
  /** The one chosen of a list. */
  chosen?: boolean
  chevron?: boolean
  preferred?: boolean
  disabled?: boolean
  /** With the line itself, for the focus to come back to. */
  onPress?: (line: Host | null) => void
  onFocus?: () => void
  attachTo?: Attach
}) {
  const lit = useSharedValue(0)
  const { attach, remember, preferred: wanted, self } = useRememberFocus({ outer: attachTo, preferred })
  const ground = useAnimatedStyle(() => ({ opacity: lit.get() }))
  const light = useAnimatedStyle(() => ({ opacity: 1 - lit.get() }))
  const content = (color: string): ReactNode => (
    <>
      <Txt variant={chosen ? 'label' : 'body'} color={color} numberOfLines={1} style={{ flex: 1 }}>
        {label}
      </Txt>
      {!!value && (
        <Txt color={color} numberOfLines={1} style={{ opacity: 0.6, maxWidth: '50%' }}>
          {value}
        </Txt>
      )}
      {chosen && <Icon name="check" size={26} color={color} />}
      {chevron && <Icon name="chevron-right" size={24} color={color} />}
    </>
  )
  return (
    <Pressable
      ref={attach}
      accessibilityRole={on === undefined ? 'button' : 'switch'}
      accessibilityLabel={[label, value].filter(Boolean).join(', ')}
      accessibilityState={{ selected: chosen, checked: on, disabled }}
      hasTVPreferredFocus={wanted}
      tvParallaxProperties={{ enabled: false }}
      onFocus={() => {
        lit.set(withTiming(1, QUICK))
        remember()
        onFocus?.()
      }}
      onBlur={() => lit.set(withTiming(0, QUICK))}
      onPress={() => !disabled && onPress?.(self())}
      style={styles.row}
    >
      <Animated.View style={[StyleSheet.absoluteFill, styles.ground, ground]} />
      <Animated.View style={[styles.content, light, disabled && { opacity: 0.4 }]}>{content(colors.foreground)}</Animated.View>
      <Animated.View aria-hidden style={[StyleSheet.absoluteFill, styles.content, ground]}>
        {content(colors.background)}
      </Animated.View>
    </Pressable>
  )
}

/** Lines that belong together, on one sheet of glass. */
export function Sheet({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <View style={{ gap: 16 }}>
      {title && <Txt variant="row">{title}</Txt>}
      <View style={styles.sheet}>{children}</View>
    </View>
  )
}

const styles = StyleSheet.create({
  row: { height: 72 },
  ground: { borderRadius: 20, backgroundColor: colors.foreground },
  content: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 18, paddingHorizontal: 26 },
  sheet: { borderRadius: 28, padding: 8, backgroundColor: colors.sheet, borderWidth: 1, borderColor: colors.line },
})
