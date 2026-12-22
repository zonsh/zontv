import type { BaseItemDto } from '@jellyfin/sdk/lib/generated-client/models'
import { shownRows } from '@zontv/core'
import { onlineManager } from '@tanstack/react-query'
import { useRouter, useScrollToTop } from 'expo-router'
import { useCallback, useRef, useState, type ReactNode } from 'react'
import { FlatList, RefreshControl, StyleSheet, View } from 'react-native'
import Animated, { useAnimatedScrollHandler, useAnimatedStyle, useSharedValue } from 'react-native-reanimated'
import { titleRoute } from '../lib/routes'
import { BAR, useLayout } from '../lib/useLayout'
import { colors, fade } from '../theme'
import { Row, type RowSpec } from './Row'

/**
 * A page of rows under what it opens with (Home's billboard, a type's title), pulled down to ask
 * again. A second tap on its place in the menu goes back up.
 */
export function RowsPage({ head, rows, refresh, empty }: { head: (scrollY: ReturnType<typeof useSharedValue<number>>) => ReactNode; rows: RowSpec[]; refresh: () => Promise<unknown>; empty?: ReactNode }) {
  const layout = useLayout()
  const router = useRouter()
  const scrollY = useSharedValue(0)
  const list = useRef<FlatList<RowSpec>>(null)
  useScrollToTop(list)
  const onScroll = useAnimatedScrollHandler((e) => {
    scrollY.set(e.contentOffset.y)
  })
  const open = useCallback((item: BaseItemDto) => router.push(titleRoute(item)), [router])
  const [pulled, setPulled] = useState(false)
  // Offline the requests wait for the network and never settle: the spinner goes at once instead.
  const pull = () => {
    if (!onlineManager.isOnline()) return
    setPulled(true)
    void refresh().finally(() => setPulled(false))
  }
  const shown = shownRows(rows)
  return (
    <View style={{ flex: 1 }}>
      <Animated.FlatList
        ref={list as never}
        data={shown}
        keyExtractor={(row) => row.key}
        renderItem={({ item }) => <Row row={item} onPress={open} />}
        ListHeaderComponent={<>{head(scrollY)}</>}
        ListEmptyComponent={<>{empty}</>}
        ItemSeparatorComponent={Gap}
        onScroll={onScroll}
        scrollEventThrottle={16}
        showsVerticalScrollIndicator={false}
        initialNumToRender={3}
        windowSize={7}
        refreshControl={<RefreshControl refreshing={pulled} onRefresh={pull} tintColor={colors.foreground} colors={['#000000']} progressBackgroundColor={colors.foreground} progressViewOffset={layout.insets.top} />}
        contentContainerStyle={{ paddingBottom: layout.bottom }}
      />
      <StatusShade scrollY={scrollY} />
    </View>
  )
}

const Gap = () => <View style={{ height: 34 }} />

/** Dark under the clock, and under the menu where that's at the top, once the page has moved up under them. */
export function StatusShade({ scrollY, from = 40 }: { scrollY: ReturnType<typeof useSharedValue<number>>; from?: number }) {
  const { insets, wide, barTop } = useLayout()
  const style = useAnimatedStyle(() => ({ opacity: Math.min(1, Math.max(0, (scrollY.get() - from) / 80)) }))
  return <Animated.View pointerEvents="none" style={[styles.shade, { height: wide ? barTop + BAR + 40 : insets.top + 34, backgroundImage: fade('to top', 0, 72, 0.95) }, style]} />
}

const styles = StyleSheet.create({ shade: { position: 'absolute', top: 0, left: 0, right: 0 } })
