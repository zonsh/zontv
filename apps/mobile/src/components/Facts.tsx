import type { BaseItemDto } from '@jellyfin/sdk/lib/generated-client/models'
import { titleFacts } from '@zontv/core'
import { StyleSheet, View } from 'react-native'
import { useGenreNames } from '../lib/genreNames'
import { useWords } from '../lib/words'
import { colors } from '../theme'
import { Solid } from './Solid'
import { Txt } from './Txt'

/** Year, age rating, length and score in one quiet line. `genres`: those before them, and only what fits beside them on a phone. */
export function Facts({ item, genres, center = false }: { item: BaseItemDto; genres?: 'all' | 'brief'; center?: boolean }) {
  const t = useWords()
  const names = useGenreNames(item, 2).map((g) => g.label)
  const { year, fsk, officialRating, length, score } = titleFacts(item, t)
  const facts = [...(genres ? names : []), year, ...(genres === 'brief' ? [] : [fsk != null ? `FSK ${fsk}` : officialRating, length])].filter((f): f is string => !!f)
  if (!facts.length && !score) return null
  return (
    <View accessible accessibilityLabel={[...facts, score && `${t.title.rating} ${score}`].filter(Boolean).join(', ')} style={[styles.facts, center && { justifyContent: 'center' }]}>
      <Txt variant="small" color={colors.soft}>
        {facts.join('  ·  ')}
      </Txt>
      {score && (
        <View style={styles.score}>
          <Solid name="star" size={13} color={colors.star} />
          <Txt variant="small" color={colors.soft}>
            {score}
          </Txt>
        </View>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  facts: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 12, rowGap: 2 },
  score: { flexDirection: 'row', alignItems: 'center', gap: 4 },
})
