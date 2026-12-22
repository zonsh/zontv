import type { BaseItemDto } from '@jellyfin/sdk/lib/generated-client/models'
import { idOf } from '@zontv/core'
import { memo, useCallback, type ReactNode } from 'react'
import { FlatList, StyleSheet, View } from 'react-native'
import { colors, GUTTER, RADIUS } from '../theme'
import { Card } from './Card'
import { ROOM, rowHeight, SIZES, useRowFocus, type CardShape } from './cards'
import { Txt } from './Txt'

const GAP = 40
/**
 * A row of cards. The focused one stands at the page's left edge and the row slides under it, as
 * on every TV: `scrollSnapOffset` has tvOS's focus engine itself land it there, in its own motion,
 * so nothing is scrolled from JavaScript. The last cards stop at the right edge, whole.
 */
export const Row = memo(function Row({
  title,
  items,
  loading,
  shape = 'landscape',
  above,
  preferred,
  onFocusItem,
  onPressItem,
}: {
  /** None: the row goes on from the one above, or what's `above` its cards names it. */
  title: string
  items: BaseItemDto[] | undefined
  loading: boolean
  shape?: CardShape
  /** Between the title and the cards (a show's seasons). */
  above?: ReactNode
  /** The id of the card that takes the focus as it appears. */
  preferred?: string
  /** None: the focus is on what's `above` the cards. */
  onFocusItem: (item: BaseItemDto | undefined) => void
  onPressItem: (item: BaseItemDto) => void
}) {
  const focus = useRowFocus()
  const { width, height } = SIZES[shape]
  const step = width + GAP
  const renderItem = useCallback(
    ({ item }: { item: BaseItemDto }) => (
      <View scrollSnapOffset={GUTTER} style={{ marginRight: GAP }}>
        <Card item={item} shape={shape} row={focus} preferred={!!preferred && item.Id === preferred} onFocus={onFocusItem} onPress={onPressItem} />
      </View>
    ),
    [shape, focus, preferred, onFocusItem, onPressItem],
  )
  return (
    <View>
      {!!title && (
        <Txt variant="row" style={styles.title}>
          {title}
        </Txt>
      )}
      {!!above && <View onFocus={() => onFocusItem(undefined)}>{above}</View>}
      {loading && !items ? (
        <View style={[styles.cards, styles.waiting, { height: rowHeight(shape) }]}>
          {Array.from({ length: 6 }, (_, i) => (
            <View key={i} style={[styles.blank, { width, height }]} />
          ))}
        </View>
      ) : (
        <FlatList
          horizontal
          data={items}
          keyExtractor={idOf}
          renderItem={renderItem}
          getItemLayout={(_, index) => ({ length: step, offset: GUTTER + step * index, index })}
          snapToAlignment="item"
          showsHorizontalScrollIndicator={false}
          initialNumToRender={7}
          windowSize={5}
          style={{ height: rowHeight(shape) }}
          contentContainerStyle={styles.cards}
        />
      )}
    </View>
  )
})

const styles = StyleSheet.create({
  title: { paddingLeft: GUTTER },
  // The last card's own gap to the right counts toward the page's edge.
  cards: { paddingVertical: ROOM, paddingLeft: GUTTER, paddingRight: GUTTER - GAP },
  waiting: { flexDirection: 'row', gap: GAP, overflow: 'hidden' },
  blank: { borderRadius: RADIUS, backgroundColor: colors.sheet },
})
