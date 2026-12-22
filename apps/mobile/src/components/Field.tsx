import { Icon } from '@zonsh/ui-native'
import { useState, type Ref } from 'react'
import { Pressable, StyleSheet, TextInput, View, type TextInputInstance, type TextInputProps } from 'react-native'
import { useAnnounce } from '../lib/useAnnounce'
import { useWords } from '../lib/words'
import { colors, fonts } from '../theme'
import { Txt } from './Txt'

/** A flat field on a quiet ground, its name over it and what's wrong with it under it. A password can be shown. */
export function Field({ label, error, password = false, ref, ...props }: Omit<TextInputProps, 'style' | 'ref'> & { label: string; error?: string; password?: boolean; ref?: Ref<TextInputInstance> }) {
  const t = useWords()
  const [focused, setFocused] = useState(false)
  const [shown, setShown] = useState(false)
  useAnnounce(error)
  return (
    <View style={{ gap: 8 }}>
      <Txt variant="small" color={colors.soft} style={{ paddingLeft: 4 }}>
        {label}
      </Txt>
      <View style={[styles.field, focused && { backgroundColor: colors.glassPressed }, !!error && { boxShadow: `inset 0 0 0 1.5px ${colors.bad}` }]}>
        <TextInput
          ref={ref}
          accessibilityLabel={label}
          accessibilityHint={error}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardAppearance="dark"
          selectionColor={colors.foreground}
          placeholderTextColor={colors.muted}
          maxFontSizeMultiplier={1.7}
          secureTextEntry={password && !shown}
          {...props}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          style={styles.input}
        />
        {password && !!props.value && (
          <Pressable accessibilityRole="button" accessibilityLabel={shown ? t.signIn.hidePassword : t.signIn.showPassword} hitSlop={12} onPress={() => setShown((x) => !x)}>
            <Icon name={shown ? 'eye-off' : 'eye'} size={20} color={colors.soft} />
          </Pressable>
        )}
      </View>
      {!!error && (
        <Txt variant="small" color={colors.bad} style={{ paddingLeft: 4 }}>
          {error}
        </Txt>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  field: { minHeight: 54, borderRadius: 18, borderCurve: 'continuous', flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 18, backgroundColor: colors.glass },
  input: { flex: 1, alignSelf: 'stretch', paddingVertical: 14, fontFamily: fonts.regular, fontSize: 17, color: colors.foreground },
})
