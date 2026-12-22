import type { BaseItemDto } from '@jellyfin/sdk/lib/generated-client/models'
import { Icon } from '@zonsh/ui-native'
import { idOf, type RowData } from '@zontv/core'
import { memo, useCallback } from 'react'
import { FlatList, Pressable, StyleSheet, View } from 'react-native'
import { openMenu } from '../lib/titleMenu'
import { cardWidth, rankedWidth, useLayout } from '../lib/useLayout'
import { colors, RADIUS } from '../theme'
import { ContinueCard, PosterCard, RankedCard, WideCard } from './Card'
import { Txt } from './Txt'

export type RowLook = 'poster' | 'wide' | 'continue' | 'ranked'

export interface RowSpec extends RowData {
  look?: RowLook
  onPress?: (item: BaseItemDto) => void
  /** Everything of the row, on a page of its own. */
  onMore?: () => void
}

/** A row of titles that scrolls sideways and rests on a card, under its name. */
export const Row = memo(function Row({ row, onPress }: { row: RowSpec; onPress: (item: BaseItemDto) => void }) {
  const { title, items, loading, look = 'poster', onMore } = row
  const layout = useLayout()
  const press = row.onPress ?? onPress
  const width = cardWidth(look === 'poster' || look === 'ranked' ? 'poster' : 'landscape', layout)
  const gap = look === 'ranked' ? 8 : 12
  const step = look === 'ranked' ? rankedWidth(width, 1) + gap : width + gap
  const menu = useCallback((item: BaseItemDto) => openMenu(item, { inContinue: look === 'continue' }), [look])
  const renderItem = useCallback(
    ({ item, index }: { item: BaseItemDto; index: number }) => {
      const card = { item, width, onPress: press, onMenu: menu }
      return look === 'ranked' ? <RankedCard {...card} rank={index + 1} /> : look === 'continue' ? <ContinueCard {...card} /> : look === 'wide' ? <WideCard {...card} /> : <PosterCard {...card} />
    },
    [look, width, press, menu],
  )
  if (!loading && !items?.length) return null
  const heading = (
    <Txt variant="row" numberOfLines={2} style={{ flexShrink: 1 }}>
      {title}
    </Txt>
  )
  return (
    <View style={{ gap: 12 }}>
      {onMore ? (
        <Pressable accessibilityRole="link" accessibilityLabel={title} onPress={onMore} hitSlop={6} style={({ pressed }) => [styles.title, { paddingLeft: layout.left, paddingRight: layout.right }, pressed && { opacity: 0.6 }]}>
          {heading}
          <Icon name="chevron-right" size={18} color={colors.muted} />
        </Pressable>
      ) : (
        <View style={[styles.title, { paddingLeft: layout.left, paddingRight: layout.right }]}>{heading}</View>
      )}
      {loading && !items ? (
        <View style={[styles.waiting, { paddingLeft: layout.left, gap }]}>
          {Array.from({ length: Math.ceil(layout.width / width) }, (_, i) => (
            <View key={i} style={[styles.blank, { width, height: look === 'poster' || look === 'ranked' ? width * 1.5 : (width * 9) / 16 }]} />
          ))}
        </View>
      ) : (
        <FlatList
          horizontal
          data={items}
          keyExtractor={idOf}
          renderItem={renderItem}
          showsHorizontalScrollIndicator={false}
          snapToInterval={look === 'ranked' ? undefined : step}
          decelerationRate={look === 'ranked' ? 'normal' : 'fast'}
          initialNumToRender={Math.ceil(layout.width / width) + 1}
          windowSize={5}
          contentContainerStyle={{ paddingLeft: layout.left, paddingRight: layout.right, gap }}
        />
      )}
    </View>
  )
})

const styles = StyleSheet.create({
  title: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  waiting: { flexDirection: 'row', overflow: 'hidden' },
  blank: { borderRadius: RADIUS, borderCurve: 'continuous', backgroundColor: colors.sheet },
})
