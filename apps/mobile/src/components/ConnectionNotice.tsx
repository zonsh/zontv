import { Icon } from '@zonsh/ui-native'
import { StyleSheet, View } from 'react-native'
import Animated, { FadeInUp, FadeOutUp } from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useConnection, useOnline } from '../lib/queryClient'
import { useAnnounce } from '../lib/useAnnounce'
import { useWords } from '../lib/words'
import { Glass } from './Glass'
import { Txt } from './Txt'

/**
 * Offline and unreachable are different troubles with different fixes: the phone has no network
 * (wait, or switch it on), or it has one and the server doesn't answer (it's retried). Said in a
 * capsule under the clock, over whatever is there, and to a screen reader with what follows from it.
 */
export function ConnectionNotice() {
  const t = useWords()
  const insets = useSafeAreaInsets()
  const online = useOnline((s) => s.online)
  const unreachable = useConnection((s) => s.unreachable)
  const [text, hint] = !online ? [t.connection.offline, t.connection.offlineHint] : unreachable ? [t.connection.unreachable, t.connection.unreachableHint] : []
  useAnnounce(text && `${text}. ${hint}`)
  if (!text) return null
  return (
    <Animated.View entering={FadeInUp.duration(260)} exiting={FadeOutUp.duration(200)} pointerEvents="none" style={[styles.place, { top: insets.top + 6 }]}>
      <View style={styles.capsule}>
        <Glass radius={19} />
        <Icon name={online ? 'cloud-off' : 'wifi-off'} size={17} />
        <Txt variant="small">{text}</Txt>
      </View>
    </Animated.View>
  )
}

const styles = StyleSheet.create({
  place: { position: 'absolute', left: 0, right: 0, alignItems: 'center' },
  capsule: { minHeight: 38, flexDirection: 'row', alignItems: 'center', gap: 9, paddingHorizontal: 16, paddingVertical: 8 },
})
