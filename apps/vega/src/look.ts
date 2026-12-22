import { StyleSheet } from 'react-native'

/** The colours of the page's TV layout. */
export const INK = '#F6F6F4'
export const GROUND = '#010101'
export const MUTED = '#A8A8A4'
export const WARNING = '#FF9C8A'

export const styles = StyleSheet.create({
  over: { ...StyleSheet.absoluteFillObject, backgroundColor: GROUND, alignItems: 'center', justifyContent: 'center' },
  // Kept to the upper half: the on-screen keyboard covers the lower one.
  overTop: { justifyContent: 'flex-start', paddingTop: 80 },
  column: { width: 1120 },
  title: { color: INK, fontSize: 64, fontWeight: '300' },
  text: { color: MUTED, fontSize: 32, lineHeight: 46, marginTop: 12 },
  row: { flexDirection: 'row', gap: 24, marginTop: 40 },
  field: { height: 100, marginTop: 32, paddingHorizontal: 36, borderRadius: 28, borderWidth: 4, borderColor: 'rgba(255,255,255,0.2)', backgroundColor: 'rgba(255,255,255,0.08)', color: INK, fontSize: 40 },
  fieldFocused: { borderColor: INK, backgroundColor: 'rgba(255,255,255,0.14)' },
  pill: { minWidth: 240, height: 88, paddingHorizontal: 52, borderRadius: 44, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.12)' },
  pillFocused: { backgroundColor: INK },
  pillText: { color: INK, fontSize: 32, fontWeight: '500' },
  pillTextFocused: { color: GROUND },
})
