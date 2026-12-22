import { useEffect } from 'react'
import { AccessibilityInfo, StyleSheet, View } from 'react-native'
import { describeProblem } from '@zontv/core'
import { useConnection } from '../lib/queryClient'
import { useWords } from '../lib/words'
import { colors, EDGE, GUTTER } from '../theme'
import { Button } from './Button'
import { Icon } from './Icon'
import { Txt } from './Txt'

/** Offline, or a server that doesn't answer: said in the corner, over whatever is there. */
export function ConnectionNotice() {
  const t = useWords()
  const { offline, unreachable } = useConnection()
  const text = offline ? t.connection.offline : unreachable ? t.connection.unreachable : undefined
  useEffect(() => {
    if (text) AccessibilityInfo.announceForAccessibility(text)
  }, [text])
  if (!text) return null
  return (
    <View pointerEvents="none" style={styles.notice}>
      <Icon name={offline ? 'wifi-off' : 'cloud-off'} size={26} />
      <Txt variant="small">{text}</Txt>
    </View>
  )
}

/** What failed to load and why, with a way to ask again. */
export function Failure({ title, error, onRetry }: { title: string; error: unknown; onRetry: () => void }) {
  const t = useWords()
  return (
    <View style={styles.failure}>
      <Txt variant="heading">{title}</Txt>
      <Txt color={colors.soft}>{describeProblem(error, t)}</Txt>
      <View style={{ flexDirection: 'row' }}>
        <Button label={t.errors.retry} icon="refresh-ccw" onPress={onRetry} preferred />
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  notice: { position: 'absolute', right: GUTTER, bottom: EDGE, flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 24, height: 60, borderRadius: 30, backgroundColor: 'rgba(40,40,44,0.92)' },
  failure: { position: 'absolute', left: GUTTER, top: 300, width: 900, gap: 24 },
})
