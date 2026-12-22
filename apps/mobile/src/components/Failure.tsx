import { describeProblem } from '@zontv/core'
import { View } from 'react-native'
import { useWords } from '../lib/words'
import { Button } from './Button'
import { Loading } from './Loading'
import { Notice } from './Notice'

/**
 * What failed to load and why, with a way to ask again; said to a screen reader (Notice).
 * `retrying`: a failed query stays failed while it's asked again, so a spinner takes its place, or
 * the retry would seem to do nothing. `fill`: in the middle of the screen.
 */
export function Failure({ title, error, onRetry, retrying = false, fill = false }: { title: string; error: unknown; onRetry: () => void; retrying?: boolean; fill?: boolean }) {
  const t = useWords()
  if (retrying) return <Loading fill={fill} />
  return (
    <View style={fill ? { flex: 1, justifyContent: 'center' } : { paddingVertical: 24 }}>
      <Notice icon="cloud-off" title={title} hint={describeProblem(error, t)}>
        <Button label={t.errors.retry} icon="refresh-ccw" onPress={onRetry} style={{ marginTop: 8 }} />
      </Notice>
    </View>
  )
}
