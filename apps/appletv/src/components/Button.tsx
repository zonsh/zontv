import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native'
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated'
import { useRememberFocus, type Attach } from '../lib/focus'
import { colors, QUICK } from '../theme'
import { Icon, type IconName } from './Icon'
import { Txt } from './Txt'

/**
 * A glass capsule that turns white under the focus, as the web's: the one lit thing on screen is
 * what answers a press. It grows by its white shape alone; the label over it is drawn twice, dark
 * and light, and never scaled.
 */
export function Button({
  label,
  icon,
  onPress,
  onFocus,
  preferred,
  quiet,
  selected,
  loading,
  disabled,
  square,
  wide,
  ref,
}: {
  label: string
  icon?: IconName
  onPress?: () => void
  onFocus?: () => void
  /** Takes the focus as it appears. */
  preferred?: boolean
  /** No glass until the focus is on it. */
  quiet?: boolean
  selected?: boolean
  loading?: boolean
  disabled?: boolean
  /** Only the icon, in a round. */
  square?: boolean
  /** Shares its line's width with the others like it. */
  wide?: boolean
  ref?: Attach
}) {
  const lit = useSharedValue(0)
  const { attach, remember, preferred: wanted } = useRememberFocus({ outer: ref, preferred })
  const shape = useAnimatedStyle(() => ({ opacity: lit.get(), transform: [{ scale: 0.96 + lit.get() * 0.04 }] }))
  const light = useAnimatedStyle(() => ({ opacity: 1 - lit.get() }))
  const dark = useAnimatedStyle(() => ({ opacity: lit.get() }))
  const content = (color: string) => (
    <>
      {loading ? <ActivityIndicator color={color} /> : icon && <Icon name={icon} solid={icon === 'play'} size={28} color={color} />}
      {!square && (
        <Txt variant="label" color={color} numberOfLines={1}>
          {label}
        </Txt>
      )}
    </>
  )
  return (
    <Pressable
      ref={attach}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected, disabled, busy: loading }}
      hasTVPreferredFocus={wanted}
      tvParallaxProperties={{ enabled: false }}
      onFocus={() => {
        lit.set(withTiming(1, QUICK))
        remember()
        onFocus?.()
      }}
      onBlur={() => lit.set(withTiming(0, QUICK))}
      // Still focusable while it works: the focus would jump away and not come back.
      onPress={() => !disabled && !loading && onPress?.()}
      style={[styles.box, square && styles.square, wide && { flex: 1 }]}
    >
      <View style={[StyleSheet.absoluteFill, styles.glass, quiet && !selected && { backgroundColor: 'transparent' }]} />
      <Animated.View style={[StyleSheet.absoluteFill, styles.white, shape]} />
      <Animated.View style={[styles.content, square && styles.squareContent, light, disabled && { opacity: 0.4 }]}>{content(colors.foreground)}</Animated.View>
      <Animated.View aria-hidden style={[StyleSheet.absoluteFill, styles.content, square && styles.squareContent, dark]}>
        {content(colors.background)}
      </Animated.View>
    </Pressable>
  )
}

/** A spinner in the middle of what's left of the screen; said, as nothing else on screen is. */
export function Loading({ label }: { label: string }) {
  return (
    <View style={styles.loading} accessible accessibilityLabel={label}>
      <ActivityIndicator size="large" color={colors.foreground} />
    </View>
  )
}

const styles = StyleSheet.create({
  box: { height: 70, borderRadius: 35, justifyContent: 'center' },
  square: { width: 70 },
  glass: { borderRadius: 35, backgroundColor: colors.glass },
  white: { top: -4, bottom: -4, left: -4, right: -4, borderRadius: 39, backgroundColor: colors.foreground, shadowColor: '#000', shadowOpacity: 0.5, shadowRadius: 18, shadowOffset: { width: 0, height: 12 } },
  // The full height in both copies: laid out alike to the pixel, or the label hops as one fades into the other.
  content: { height: 70, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 14, paddingHorizontal: 34 },
  squareContent: { paddingHorizontal: 0 },
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center' },
})
