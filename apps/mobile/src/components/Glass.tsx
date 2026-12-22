import { BlurView } from 'expo-blur'
import { GlassView, isGlassEffectAPIAvailable, isLiquidGlassAvailable } from 'expo-glass-effect'
import { Platform, StyleSheet, View } from 'react-native'
import { colors } from '../theme'

/** The system's own glass (iOS 26 and later): it bends what's under it and answers the finger. */
const SYSTEM = Platform.OS === 'ios' && isLiquidGlassAvailable() && isGlassEffectAPIAvailable()

/**
 * A capsule's ground, filling its parent: the system's glass where it has one, a blur on an older
 * iPhone, and on Android a dark ground nearly without anything showing through, which stays
 * readable over any picture. The system itself makes it solid for who asked for less transparency.
 */
export function Glass({ radius, interactive = false }: { radius: number; interactive?: boolean }) {
  const shape = [StyleSheet.absoluteFill, { borderRadius: radius, borderCurve: 'continuous' as const }]
  if (SYSTEM) return <GlassView pointerEvents="none" glassEffectStyle="regular" colorScheme="dark" tintColor="rgba(18,18,20,0.45)" isInteractive={interactive} style={shape} />
  if (Platform.OS === 'ios') return <BlurView pointerEvents="none" intensity={60} tint="systemChromeMaterialDark" style={[shape, styles.edge]} />
  return <View pointerEvents="none" style={[shape, styles.edge, { backgroundColor: colors.solidGlass }]} />
}

const styles = StyleSheet.create({ edge: { overflow: 'hidden', borderWidth: StyleSheet.hairlineWidth, borderColor: colors.line } })
