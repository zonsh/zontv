import { Icon, Switch } from '@zonsh/ui-native'
import type { ReactNode } from 'react'
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native'
import { colors } from '../theme'
import { Txt } from './Txt'

/** Lines that belong together on one quiet sheet, under their name. */
export function Lines({ title, hint, children }: { title?: string; hint?: string; children: ReactNode }) {
  return (
    <View style={{ gap: 10 }}>
      {title && (
        <Txt variant="row" style={{ paddingLeft: 6 }}>
          {title}
        </Txt>
      )}
      <View style={styles.sheet}>{children}</View>
      {hint && (
        <Txt variant="small" color={colors.muted} style={{ paddingHorizontal: 18 }}>
          {hint}
        </Txt>
      )}
    </View>
  )
}

/** One line: a setting with its value, a switch, or one of a list's choices. */
export function Line({
  label,
  value,
  hint,
  on,
  chosen,
  chevron,
  bad,
  disabled,
  lead,
  onPress,
}: {
  label: string
  value?: string
  hint?: string
  /** A switch's state. */
  on?: boolean
  /** Of a list's choices, whether this is the one. */
  chosen?: boolean
  chevron?: boolean
  /** It ends or loses something. */
  bad?: boolean
  disabled?: boolean
  /** Before the words: a face, an icon. */
  lead?: ReactNode
  onPress?: () => void
}) {
  const toggles = on !== undefined
  // Large text leaves no room for both on a line: the value goes under its name.
  const beside = useWindowDimensions().fontScale <= 1.3
  return (
    <Pressable
      accessibilityRole={toggles ? 'switch' : chosen !== undefined ? 'radio' : onPress ? 'button' : 'text'}
      accessibilityLabel={[label, value].filter(Boolean).join(', ')}
      accessibilityHint={hint}
      accessibilityState={{ checked: toggles ? on : chosen, disabled }}
      disabled={disabled || !onPress}
      onPress={onPress}
      style={({ pressed }) => [styles.line, pressed && { backgroundColor: colors.sheet }, disabled && { opacity: 0.45 }]}
    >
      {lead}
      {/* The name whole, and the value in what's left of the line. */}
      <View style={value && beside && !hint ? styles.whole : styles.words}>
        <Txt color={bad ? colors.bad : colors.foreground}>{label}</Txt>
        {!!value && !beside && <Txt color={colors.muted}>{value}</Txt>}
        {!!hint && (
          <Txt variant="small" color={colors.muted}>
            {hint}
          </Txt>
        )}
      </View>
      {!!value && beside && (
        <Txt color={colors.muted} numberOfLines={1} style={[{ textAlign: 'right' }, hint ? { maxWidth: '46%' } : { flex: 1 }]}>
          {value}
        </Txt>
      )}
      {toggles && (
        // The whole line is the switch; the picture of one only shows it.
        <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <Switch checked={on} onCheckedChange={() => {}} label="" />
        </View>
      )}
      {chosen && <Icon name="check" size={20} color={colors.foreground} />}
      {chevron && <Icon name="chevron-right" size={18} color={colors.muted} />}
    </Pressable>
  )
}

const styles = StyleSheet.create({
  words: { flex: 1, gap: 2 },
  whole: { maxWidth: '66%' },
  sheet: { borderRadius: 24, borderCurve: 'continuous', overflow: 'hidden', backgroundColor: colors.sheet },
  line: { minHeight: 54, flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 18, paddingVertical: 13 },
})
