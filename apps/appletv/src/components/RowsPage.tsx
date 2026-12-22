import type { BaseItemDto } from '@jellyfin/sdk/lib/generated-client/models'
import { shownRows, type RowData } from '@zontv/core'
import { useImperativeHandle, useState, type ReactNode, type Ref } from 'react'
import { StyleSheet, TVFocusGuideView, View } from 'react-native'
import Animated, { useAnimatedStyle, useDerivedValue, withTiming } from 'react-native-reanimated'
import { sendFocus, type Attach, type Host } from '../lib/focus'
import type { Zone } from '../lib/back'
import { useSettled } from '../lib/useSettled'
import { GLIDE, GUTTER, UNSEEN } from '../theme'
import { BillboardArt, TitleInfo } from './Billboard'
import { rowHeight, type CardShape } from './cards'
import { Row } from './Row'

/** Where the rows start under a page's title, and where the row with the focus stands. */
const ROWS_TOP = 790
const ROW_AT = 610
const ROW_GAP = 26
/** A row's title over its cards. */
const TITLE = 36

export interface RowSpec extends RowData {
  shape?: CardShape
  above?: ReactNode
  /** The title at the top stays as it is while the focus is in this row. */
  quiet?: boolean
  onPress?: (item: BaseItemDto) => void
}

/** What the screen around a page can ask of it. */
export interface PageHandle {
  /** The focus up to the buttons under the title; false where there are none. */
  toTop: () => boolean
  hasTop: boolean
}

/**
 * A page of rows (Home, Films, Shows, a title): one title large at the top, the rows under it. In
 * the rows, the title at the top is the one with the focus, and the row in view stands just under
 * it while those above fade away behind it.
 *
 * The page is one tall scroll view, and tvOS's focus engine does the moving: each row says where
 * it wants to stand (`scrollSnapOffset`), the title and the art stand still behind it.
 */
export function RowsPage({
  featured,
  actions,
  rows,
  empty,
  onPressItem,
  onZone,
  ref,
}: {
  featured: BaseItemDto | undefined
  /** The buttons under the featured title. `first` goes on the one Back comes to. */
  actions?: (first: Attach) => ReactNode
  rows: RowSpec[]
  empty?: ReactNode
  onPressItem: (item: BaseItemDto) => void
  onZone?: (zone: Zone) => void
  ref?: Ref<PageHandle>
}) {
  const shown = shownRows(rows)
  const [focused, setFocused] = useState<BaseItemDto>()
  // Which row has the focus, by name: rows can still come in above it. None: the buttons on top.
  const [row, setRow] = useState<string>()
  const inRows = row !== undefined
  const at = shown.findIndex((r) => r.key === row)
  const quiet = shown[at]?.quiet
  // Settled a moment after the focus rests: a quick run along a row loads nothing on its way.
  const title = useSettled(inRows && !quiet ? (focused ?? featured) : (featured ?? shown.find((r) => r.items?.length)?.items?.[0]), 160)

  const [first, setFirst] = useState<Host | null>(null)
  const hasTop = !!featured && !!actions
  useImperativeHandle(ref, () => ({ hasTop, toTop: () => (first ? (sendFocus(first), true) : false) }), [hasTop, first])

  const below = useDerivedValue(() => withTiming(inRows ? 1 : 0, GLIDE), [inRows])
  const top = useAnimatedStyle(() => ({ opacity: Math.max(UNSEEN, 1 - below.get() * 1.6) }))

  const last = shown.at(-1)
  return (
    <View style={StyleSheet.absoluteFill}>
      <BillboardArt item={title} />
      <View pointerEvents="none" style={styles.info}>
        {title && <TitleInfo item={title} />}
        {!title && !shown.length && empty}
      </View>
      <Animated.ScrollView
        snapToAlignment="item"
        showsVerticalScrollIndicator={false}
        style={StyleSheet.absoluteFill}
        // Room for the last row to come up to its place as well.
        contentContainerStyle={{ paddingBottom: last ? Math.max(0, SCREEN_LEFT - TITLE - rowHeight(last.shape ?? 'landscape')) : 0 }}
      >
        {/* The whole width, so Up from any card of the first row finds the buttons at its left. */}
        <TVFocusGuideView autoFocus scrollSnapOffset={0} style={styles.top}>
          {featured && actions && (
            <Animated.View
              style={[styles.actions, top]}
              onFocus={() => {
                setRow(undefined)
                onZone?.('top')
              }}
            >
              {actions(setFirst)}
            </Animated.View>
          )}
        </TVFocusGuideView>
        {shown.map((spec, i) => (
          <PageRow
            key={spec.key}
            passed={inRows && i < at}
            last={i === shown.length - 1}
            // Anything in it: a card, or the seasons above the cards.
            onFocus={() => {
              setRow(spec.key)
              onZone?.('rows')
            }}
          >
            <Row title={spec.title} items={spec.items} loading={spec.loading} shape={spec.shape} above={spec.above} onFocusItem={setFocused} onPressItem={spec.onPress ?? onPressItem} />
          </PageRow>
        ))}
      </Animated.ScrollView>
    </View>
  )
}

/** Under where a row stands, down to the screen's edge. */
const SCREEN_LEFT = 1080 - ROW_AT

/** A row's place on the page; those the focus has gone past make way for the title at the top. */
function PageRow({ passed, last, onFocus, children }: { passed: boolean; last: boolean; onFocus: () => void; children: ReactNode }) {
  const gone = useDerivedValue(() => withTiming(passed ? 1 : 0, GLIDE), [passed])
  const style = useAnimatedStyle(() => ({ opacity: Math.max(UNSEEN, 1 - gone.get() * 1.4) }))
  return (
    <Animated.View onFocus={onFocus} scrollSnapOffset={ROW_AT} style={[{ marginBottom: last ? 0 : ROW_GAP }, style]}>
      {children}
    </Animated.View>
  )
}

const styles = StyleSheet.create({
  // Its foot stands still, just over the buttons and the row in view, however tall the words are.
  info: { position: 'absolute', top: 140, height: 410, left: GUTTER, width: 920, justifyContent: 'flex-end' },
  top: { height: ROWS_TOP, justifyContent: 'flex-end', paddingBottom: 130 },
  actions: { flexDirection: 'row', gap: 20, paddingLeft: GUTTER },
})
