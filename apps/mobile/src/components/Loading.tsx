import { Spinner } from '@zonsh/ui-native'
import { View } from 'react-native'
import { useWords } from '../lib/words'

/** A spinner in the middle while something loads, read out in the profile's language. `fill`: of the whole screen. */
export function Loading({ fill = false }: { fill?: boolean }) {
  const t = useWords()
  return (
    <View style={fill ? { flex: 1, alignItems: 'center', justifyContent: 'center' } : { alignItems: 'center', paddingVertical: 32 }}>
      <Spinner label={t.player.loading} />
    </View>
  )
}
