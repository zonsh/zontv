import { Dimensions, StyleSheet } from 'react-native'

/** The colours of the page's TV layout. */
export const INK = '#F6F6F4'
export const GROUND = '#010101'
export const MUTED = '#A8A8A4'
export const WARNING = '#FF9C8A'

/** Sizes are those of the page, drawn for 1920 wide: Vega counts 960 across the same screen. */
const px = (n: number) => (n * Dimensions.get('window').width) / 1920

export const styles = StyleSheet.create({
  over: { ...StyleSheet.absoluteFillObject, backgroundColor: GROUND, alignItems: 'center', justifyContent: 'center' },
  // Kept to the upper half: the on-screen keyboard covers the lower one.
  overTop: { justifyContent: 'flex-start', paddingTop: px(80) },
  column: { width: px(1120) },
  title: { color: INK, fontSize: px(64), fontWeight: '300' },
  text: { color: MUTED, fontSize: px(32), lineHeight: px(46), marginTop: px(12) },
  row: { flexDirection: 'row', gap: px(24), marginTop: px(40) },
  field: { height: px(100), justifyContent: 'center', marginTop: px(32), paddingHorizontal: px(36), borderRadius: px(28), borderWidth: px(4), borderColor: 'rgba(255,255,255,0.2)', backgroundColor: 'rgba(255,255,255,0.08)', color: INK, fontSize: px(40) },
  fieldText: { color: INK, fontSize: px(40) },
  // A text field's own words start at its top on Vega.
  fieldTyping: { paddingTop: px(20) },
  fieldFocused: { borderColor: INK, backgroundColor: 'rgba(255,255,255,0.14)' },
  pill: { minWidth: px(240), height: px(88), paddingHorizontal: px(52), borderRadius: px(44), alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.12)' },
  pillFocused: { backgroundColor: INK },
  pillText: { color: INK, fontSize: px(32), fontWeight: '500' },
  pillTextFocused: { color: GROUND },
})
