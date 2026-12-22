import { StyleSheet, useWindowDimensions, View } from 'react-native'
import { Mark } from './Solid'

/** The brand's moon behind the sign-in and the profiles, larger than the window and faint, as the web's. */
export function Moon() {
  const { width, height } = useWindowDimensions()
  const size = Math.max(Math.min(width, height) * 1.25, height * 0.62)
  return (
    <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[StyleSheet.absoluteFill, styles.sky]}>
      <Mark size={size} color="rgba(245,245,244,0.085)" />
    </View>
  )
}

const styles = StyleSheet.create({ sky: { alignItems: 'center', justifyContent: 'center', overflow: 'hidden', backgroundImage: 'radial-gradient(circle at 50% 42%, #17171a 0%, #000000 68%)' } })
