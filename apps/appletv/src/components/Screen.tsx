import type { ReactNode } from 'react'
import { StyleSheet, View } from 'react-native'
import { FocusMemory, useFocusMemory } from '../lib/focus'

/** What every screen stands on: the black ground, and its memory of the focus (lib/focus.ts). */
export function Screen({ children }: { children: ReactNode }) {
  const memory = useFocusMemory()
  return (
    <FocusMemory value={memory}>
      <View style={styles.screen}>{children}</View>
    </FocusMemory>
  )
}

const styles = StyleSheet.create({ screen: { flex: 1, backgroundColor: '#000' } })
