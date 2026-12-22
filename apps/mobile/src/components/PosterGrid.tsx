import type { BaseItemDto } from '@jellyfin/sdk/lib/generated-client/models'
import { idOf } from '@zontv/core'
import { useRouter, useScrollToTop } from 'expo-router'
import { useCallback, useRef, type ReactElement, type ReactNode } from 'react'
import { FlatList, View } from 'react-native'
import Animated, { useAnimatedScrollHandler, useSharedValue } from 'react-native-reanimated'
import { titleRoute } from '../lib/routes'
import { openMenu } from '../lib/titleMenu'
import { useLayout } from '../lib/useLayout'
import { PosterCard } from './Card'
import { StatusShade } from './RowsPage'

const GAP = 12

/** Posters edge to edge between the page's gutters, three to a row on a phone and more as the window widens, under the page's `head`. */
export function PosterGrid({ items, head, empty, foot, onEnd, top = false }: { items: BaseItemDto[]; head?: ReactNode; empty?: ReactElement | null; foot?: ReactElement | null; onEnd?: () => void; /** Its place in the menu tapped again goes back up. */ top?: boolean }) {
  const layout = useLayout()
  const router = useRouter()
  const list = useRef<FlatList<BaseItemDto>>(null)
  const none = useRef(null)
  useScrollToTop(top ? list : none)
  const scrollY = useSharedValue(0)
  const onScroll = useAnimatedScrollHandler((e) => {
    scrollY.set(e.contentOffset.y)
  })
  const least = layout.tablet ? 138 : 104
  const columns = Math.max(3, Math.floor((layout.room + GAP) / (least + GAP)))
  const width = Math.floor((layout.room - (columns - 1) * GAP) / columns)
  const renderItem = useCallback(({ item }: { item: BaseItemDto }) => <PosterCard item={item} width={width} onPress={(i) => router.push(titleRoute(i))} onMenu={openMenu} />, [width, router])
  return (
    <View style={{ flex: 1 }}>
      <Animated.FlatList
        ref={list as never}
        key={columns}
        data={items}
        numColumns={columns}
        keyExtractor={idOf}
        renderItem={renderItem}
        ListHeaderComponent={<>{head}</>}
        ListEmptyComponent={empty ?? undefined}
        ListFooterComponent={foot ?? undefined}
        onScroll={onScroll}
        scrollEventThrottle={16}
        onEndReached={onEnd}
        onEndReachedThreshold={1.2}
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        columnWrapperStyle={{ gap: GAP, paddingLeft: layout.left, paddingRight: layout.right }}
        contentContainerStyle={{ gap: GAP, paddingBottom: layout.bottom }}
      />
      {!!head && <StatusShade scrollY={scrollY} from={10} />}
    </View>
  )
}
