import type { BaseItemDto } from '@jellyfin/sdk/lib/generated-client/models'
import { idOf } from '@zontv/core'
import { useIsFocused, useRouter } from 'expo-router'
import { memo, useEffect, useRef, useState } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'
import Animated, { useAnimatedRef, useAnimatedScrollHandler, useAnimatedStyle, useReducedMotion, useSharedValue, type SharedValue } from 'react-native-reanimated'
import { titleRoute, watchRoute } from '../lib/routes'
import { heroHeight, useLayout, type Layout } from '../lib/useLayout'
import { useScreenReader } from '../lib/useScreenReader'
import { usePlayTarget } from '../lib/usePlayTarget'
import { useWords } from '../lib/words'
import { colors, fade } from '../theme'
import { Button } from './Button'
import { Facts } from './Facts'
import { ListButton } from './ListButton'
import { Art, TitleName } from './Picture'
import { Txt } from './Txt'

/** How long a title stays before the next one comes, and after a finger moved it. */
const STAY_MS = 9000

/** Black over a picture where the words are and where the page goes on; `side`: words at the left too. */
export function Shade({ side }: { side: boolean }) {
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <View style={[styles.head, { backgroundImage: fade('to top', 0, 100, 0.5) }]} />
      {side && <View style={[StyleSheet.absoluteFill, { backgroundImage: fade('to left', 28, 100, 0.8) }]} />}
      <View style={[StyleSheet.absoluteFill, { backgroundImage: fade('to bottom', side ? 45 : 38, 97) }]} />
    </View>
  )
}

/**
 * The titles a page opens with, large, one at a time: a swipe brings the next, as does a while
 * without one. The pictures move slower than the finger, so the words slide over them.
 */
export function Billboard({ items, scrollY }: { items: BaseItemDto[]; scrollY: SharedValue<number> }) {
  const layout = useLayout()
  const t = useWords()
  const { width } = layout
  const height = heroHeight(layout)
  const reduced = useReducedMotion()
  const still = useScreenReader() || reduced
  const focused = useIsFocused()
  const pager = useAnimatedRef<Animated.ScrollView>()
  const x = useSharedValue(0)
  const [at, setAt] = useState(0)
  const [touched, setTouched] = useState(0)
  const count = items.length
  const onScroll = useAnimatedScrollHandler((e) => {
    x.set(e.contentOffset.x)
  })
  useEffect(() => {
    if (count < 2 || still || !focused) return
    const timer = setTimeout(() => {
      const next = (at + 1) % count
      pager.current?.scrollTo({ x: next * width, animated: true })
      setAt(next)
    }, STAY_MS)
    return () => clearTimeout(timer)
  }, [at, touched, count, still, focused, width, pager])
  // The window turned: on the same title still.
  const latest = useRef(at)
  useEffect(() => {
    latest.current = at
  }, [at])
  useEffect(() => pager.current?.scrollTo({ x: latest.current * width, animated: false }), [width, pager])
  // The picture stays behind as the page moves up over it.
  const behind = useAnimatedStyle(() => ({ transform: [{ translateY: Math.max(0, scrollY.get()) * 0.35 }] }))

  return (
    <View accessibilityLabel={t.home.featured(at + 1, count)} style={{ height, overflow: 'hidden' }}>
      <Animated.ScrollView
        ref={pager}
        horizontal
        pagingEnabled
        scrollEnabled={count > 1}
        showsHorizontalScrollIndicator={false}
        onScroll={onScroll}
        scrollEventThrottle={16}
        onScrollBeginDrag={() => setTouched((n) => n + 1)}
        onMomentumScrollEnd={(e) => setAt(Math.max(0, Math.min(count - 1, Math.round(e.nativeEvent.contentOffset.x / width))))}
      >
        {items.map((item, i) => (
          <Slide key={idOf(item)} item={item} index={i} near={Math.abs(i - at) <= 1 || (at === count - 1 && i === 0)} x={x} width={width} height={height} behind={behind} layout={layout} />
        ))}
      </Animated.ScrollView>
      {count > 1 && (
        <View pointerEvents="none" style={[styles.dots, layout.wide ? { right: layout.right, bottom: 58 } : { left: 0, right: 0, bottom: 12 }]}>
          {items.map((item, i) => (
            <Dot key={idOf(item)} index={i} x={x} width={width} />
          ))}
        </View>
      )}
    </View>
  )
}

const Slide = memo(function Slide({ item, index, near, x, width, height, behind, layout }: { item: BaseItemDto; index: number; near: boolean; x: SharedValue<number>; width: number; height: number; behind: object; layout: Layout }) {
  const router = useRouter()
  const slower = useAnimatedStyle(() => ({ transform: [{ translateX: (x.get() - index * width) * 0.4 }] }))
  const words = useAnimatedStyle(() => ({ opacity: 1 - Math.min(1, Math.abs(x.get() - index * width) / (width * 0.6)) }))
  return (
    <View style={{ width, height, overflow: 'hidden' }}>
      <Animated.View style={[StyleSheet.absoluteFill, slower]}>
        <Animated.View style={[StyleSheet.absoluteFill, behind]}>{near && <Art item={item} width={layout.wide ? width : height * 1.6} />}</Animated.View>
      </Animated.View>
      <Shade side={layout.wide || layout.short} />
      {/* The picture opens the title; the words and buttons over it say so to a screen reader. */}
      <Pressable accessible={false} onPress={() => router.push(titleRoute(item))} style={StyleSheet.absoluteFill} />
      <Animated.View pointerEvents="box-none" style={[styles.words, { paddingLeft: layout.left, paddingRight: layout.right, paddingBottom: layout.wide ? 40 : 34 }, words]}>
        {near && <SlideWords item={item} layout={layout} />}
      </Animated.View>
    </View>
  )
})

function SlideWords({ item, layout }: { item: BaseItemDto; layout: Layout }) {
  const t = useWords()
  const router = useRouter()
  const play = usePlayTarget(item, t)
  const side = layout.wide || layout.short
  const start = () => (play.target ? router.push(watchRoute(play.target)) : play.failed && play.retry())
  const logo = layout.wide ? { width: 400, height: 150 } : layout.tablet ? { width: 360, height: 140 } : layout.short ? { width: 220, height: 80 } : { width: Math.min(280, layout.room * 0.78), height: 112 }
  return (
    <View pointerEvents="box-none" style={side ? styles.left : styles.center}>
      <TitleName item={item} {...logo} align={side ? 'left' : 'center'} />
      <Facts item={item} genres={side || layout.tablet ? 'all' : 'brief'} center={!side} />
      {layout.wide && !!item.Overview && (
        <Txt color={colors.soft} numberOfLines={3} style={{ maxWidth: 540 }}>
          {item.Overview}
        </Txt>
      )}
      <View style={[styles.buttons, !side && !layout.tablet && { alignSelf: 'stretch' }]}>
        <Button kind="primary" icon={play.failed ? 'refresh-ccw' : 'play'} label={play.label} loading={play.waiting} disabled={!play.waiting && !play.target && !play.failed} onPress={start} style={side || layout.tablet ? styles.wideButton : { flex: 1 }} />
        <ListButton item={item} style={side || layout.tablet ? undefined : { flex: 1 }} />
        {layout.wide && <Button glass icon="info" label={t.title.moreInfo} onPress={() => router.push(titleRoute(item))} />}
      </View>
    </View>
  )
}

function Dot({ index, x, width }: { index: number; x: SharedValue<number>; width: number }) {
  const style = useAnimatedStyle(() => {
    const here = 1 - Math.min(1, Math.abs(x.get() / width - index))
    return { width: 6 + here * 10, opacity: 0.35 + here * 0.65 }
  })
  return <Animated.View style={[styles.dot, style]} />
}

/** A page's place on top while its titles come. */
export function BillboardWaiting() {
  const layout = useLayout()
  return <View style={{ height: heroHeight(layout), backgroundImage: 'linear-gradient(to bottom, #161618, #000000 90%)' }} />
}

const styles = StyleSheet.create({
  head: { position: 'absolute', top: 0, left: 0, right: 0, height: 150 },
  words: { ...StyleSheet.absoluteFill, justifyContent: 'flex-end' },
  center: { alignItems: 'center', gap: 14 },
  left: { alignItems: 'flex-start', gap: 16, maxWidth: 640 },
  buttons: { flexDirection: 'row', gap: 10, marginTop: 4 },
  wideButton: { minWidth: 168 },
  dots: { position: 'absolute', flexDirection: 'row', justifyContent: 'center', gap: 6 },
  dot: { height: 6, borderRadius: 3, backgroundColor: colors.foreground },
})
