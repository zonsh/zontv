import { Icon, Spinner, type IconName } from '@zonsh/ui-native'
import { Pressable, StyleSheet, View, type AccessibilityState, type StyleProp, type ViewStyle } from 'react-native'
import { colors } from '../theme'
import { Glass } from './Glass'
import { Solid } from './Solid'
import { Txt } from './Txt'

/**
 * A flat capsule: white for the one thing to press, a quiet ground for the rest, none for a plain
 * one. Pressed, its ground changes; the label stays where it is.
 */
export function Button({
  label,
  icon,
  onPress,
  kind = 'quiet',
  loading = false,
  disabled = false,
  small = false,
  glass = false,
  state,
  style,
}: {
  label: string
  icon?: IconName
  onPress?: () => void
  kind?: 'primary' | 'quiet' | 'plain'
  loading?: boolean
  disabled?: boolean
  small?: boolean
  /**
   * Over a picture: a ground dark enough for the label to read on any. Not the system's glass,
   * which stays away for good once something above it has faded.
   */
  glass?: boolean
  state?: AccessibilityState
  style?: StyleProp<ViewStyle>
}) {
  const color = kind === 'primary' ? '#000' : colors.foreground
  const ground = (pressed: boolean) =>
    kind === 'primary' ? (pressed ? '#c9c9c7' : colors.foreground) : kind === 'quiet' ? (pressed ? colors.glassPressed : colors.glass) : pressed ? colors.sheet : 'transparent'
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: disabled || loading, busy: loading, ...state }}
      disabled={disabled || loading}
      onPress={onPress}
      style={({ pressed }) => [styles.button, small && styles.small, { backgroundColor: glass ? (pressed ? '#4a4a4f' : 'rgba(40,40,44,0.8)') : ground(pressed) }, disabled && { opacity: 0.4 }, style]}
    >
      {loading ? <Spinner color={color} size="sm" /> : icon === 'play' ? <Solid name="play" size={small ? 16 : 19} color={color} /> : icon ? <Icon name={icon} size={small ? 17 : 20} color={color} /> : null}
      <Txt variant={small ? 'small' : 'label'} color={color} numberOfLines={1} style={[{ flexShrink: 1 }, small && styles.smallLabel]}>
        {label}
      </Txt>
    </Pressable>
  )
}

/** A round glass button over a picture: Back, close. */
export function RoundButton({ icon, label, onPress, size = 44 }: { icon: IconName; label: string; onPress: () => void; size?: number }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} hitSlop={8} style={({ pressed }) => [{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }, pressed && { opacity: 0.6 }]}>
      <Glass radius={size / 2} interactive />
      <Icon name={icon} size={size * 0.5} color={colors.foreground} />
    </Pressable>
  )
}

/** An icon over its word, for what can be done with a title: My list, Watched. */
export function IconAction({ icon, label, on, onPress }: { icon: IconName; label: string; on?: boolean; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected: on }} onPress={onPress} style={({ pressed }) => [styles.action, pressed && { opacity: 0.55 }]}>
      <View style={styles.actionIcon}>
        <Icon name={icon} size={24} color={colors.foreground} />
      </View>
      <Txt variant="small" color={colors.soft} numberOfLines={1} maxFontSizeMultiplier={1.4}>
        {label}
      </Txt>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  button: { minHeight: 50, borderRadius: 25, borderCurve: 'continuous', paddingHorizontal: 24, paddingVertical: 8, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10 },
  small: { minHeight: 38, borderRadius: 19, paddingHorizontal: 16, paddingVertical: 6, gap: 7 },
  smallLabel: { fontFamily: 'LichtSans-Medium' },
  action: { minWidth: 72, alignItems: 'center', gap: 6 },
  actionIcon: { height: 28, justifyContent: 'center' },
})
