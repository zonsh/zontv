import { type ReactNode, useState } from 'react'
import { Pressable, Text, View } from 'react-native'
import { styles } from './look.ts'

/** As the page's own buttons: glass, and white with dark words where the focus is. */
export function Pill({ label, onPress, first }: { label: string; onPress: () => void; first?: boolean }) {
  const [focused, setFocused] = useState(false)
  return (
    <Pressable
      accessibilityRole="button"
      hasTVPreferredFocus={first}
      onPress={onPress}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      style={[styles.pill, focused && styles.pillFocused]}
    >
      <Text style={[styles.pillText, focused && styles.pillTextFocused]}>{label}</Text>
    </Pressable>
  )
}

/** A screen of the app's own, over the page. */
export function Over({ title, text, top, children }: { title: string; text: string; top?: boolean; children: ReactNode }) {
  return (
    <View style={[styles.over, top && styles.overTop]}>
      <View style={styles.column}>
        <Text style={styles.title}>{title}</Text>
        <Text style={styles.text}>{text}</Text>
        {children}
      </View>
    </View>
  )
}
