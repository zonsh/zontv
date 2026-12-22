import { useImperativeHandle, useRef, useState, type Ref } from 'react'
import { Pressable, StyleSheet, TextInput, View, type TextInputInstance, type TextInputProps } from 'react-native'
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated'
import { useRememberFocus } from '../lib/focus'
import { colors, QUICK } from '../theme'
import { Txt } from './Txt'

export interface FieldHandle {
  /** Opens the keyboard on it. */
  edit: () => void
}

/**
 * A text field. What's seen and has the focus is a button with the text on it, white under the
 * focus as every other; the field itself is out of sight and only brings tvOS's keyboard, which
 * an iPhone nearby can type into. (UITextField draws its own shape and focus, in tvOS's style.)
 */
export function Field({
  label,
  value = '',
  error,
  preferred,
  placeholder,
  secureTextEntry,
  ref,
  ...props
}: Omit<TextInputProps, 'ref' | 'style'> & { label: string; error?: string; preferred?: boolean; ref?: Ref<FieldHandle> }) {
  const input = useRef<TextInputInstance>(null)
  const [editing, setEditing] = useState(false)
  const lit = useSharedValue(0)
  const { attach, remember, preferred: wanted } = useRememberFocus({ preferred })
  const ground = useAnimatedStyle(() => ({ opacity: lit.get() }))
  const light = useAnimatedStyle(() => ({ opacity: 1 - lit.get() }))
  useImperativeHandle(ref, () => ({ edit: () => input.current?.focus() }), [])
  const shown = secureTextEntry ? '•'.repeat(value.length) : value
  const text = (color: string) => (
    <Txt variant="title" color={color} numberOfLines={1} style={!shown && { opacity: 0.45 }}>
      {shown || placeholder || ' '}
    </Txt>
  )
  return (
    <View style={{ gap: 12 }}>
      <Txt variant="small" color={colors.soft}>
        {label}
      </Txt>
      <Pressable
        ref={attach}
        accessibilityLabel={label}
        accessibilityValue={{ text: secureTextEntry ? undefined : value }}
        hasTVPreferredFocus={wanted}
        tvParallaxProperties={{ enabled: false }}
        onFocus={() => {
          lit.set(withTiming(1, QUICK))
          remember()
        }}
        onBlur={() => lit.set(withTiming(0, QUICK))}
        onPress={() => input.current?.focus()}
        style={styles.field}
      >
        <View style={[StyleSheet.absoluteFill, styles.ground, { backgroundColor: colors.glass }]} />
        <Animated.View style={[StyleSheet.absoluteFill, styles.ground, { backgroundColor: colors.foreground }, ground]} />
        <Animated.View style={[styles.text, light]}>{text(colors.foreground)}</Animated.View>
        <Animated.View aria-hidden style={[StyleSheet.absoluteFill, styles.text, ground]}>
          {text(colors.background)}
        </Animated.View>
      </Pressable>
      <TextInput
        ref={input}
        aria-hidden
        focusable={editing}
        autoCapitalize="none"
        autoCorrect={false}
        value={value}
        placeholder={placeholder}
        secureTextEntry={secureTextEntry}
        {...props}
        onFocus={() => setEditing(true)}
        onBlur={() => setEditing(false)}
        style={styles.unseen}
      />
      {!!error && (
        <Txt variant="small" color={colors.bad} accessibilityLiveRegion="polite">
          {error}
        </Txt>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  field: { height: 76 },
  ground: { borderRadius: 22 },
  text: { flex: 1, justifyContent: 'center', paddingHorizontal: 28 },
  unseen: { position: 'absolute', top: 40, left: 0, width: 10, height: 10, opacity: 0.01 },
})
