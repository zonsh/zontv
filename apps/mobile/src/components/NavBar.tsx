import { haptic, Icon, type IconName } from '@zonsh/ui-native'
import { useEffect, useState, type ReactNode } from 'react'
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native'
import { Gesture, GestureDetector } from 'react-native-gesture-handler'
import Animated, { runOnJS, useAnimatedStyle, useReducedMotion, useSharedValue, withSpring, withTiming } from 'react-native-reanimated'
import { useWords } from '../lib/words'
import { BAR, useLayout } from '../lib/useLayout'
import { colors, fade, QUICK, SPRING } from '../theme'
import { Face } from './Face'
import { Glass } from './Glass'
import { Mark } from './Solid'
import { Txt } from './Txt'

/** The places of the menu, by their route's name. */
export type Place = 'index' | 'shows' | 'films' | 'list' | 'search' | 'you'

const PLACES: { place: Place; icon: IconName }[] = [
  { place: 'index', icon: 'home' },
  { place: 'shows', icon: 'tv' },
  { place: 'films', icon: 'film' },
  { place: 'list', icon: 'bookmark' },
  { place: 'search', icon: 'search' },
  { place: 'you', icon: 'user' },
]
/** Along the top the names stand on their own; search and the profile are signs there, as on the TV and the web. */
const TOP: Place[] = ['search', 'index', 'shows', 'films', 'list', 'you']

const PAD = 5
/** The widest the capsule under the thumb gets, on a tablet held upright. */
const MAX_WIDTH = 460
/** From this text size on, the words under the icons make way: held, an icon says its own (iOS's large content viewer). */
const WORDS_UNTIL = 1.35

interface Item {
  place: Place
  label: string
  cell: (color: string) => ReactNode
}

/**
 * The menu: one glass capsule floating over the page, under the thumb on a phone, along the top on
 * a tablet on its side. A white shape glides to the place chosen; inside it lies a second capsule
 * with dark icons, exactly over the first, so an icon half under its edge is half dark, half
 * light. A finger can take the shape along the capsule, and it settles where it's let go.
 */
export function NavBar({ here, onChoose }: { here: Place; onChoose: (place: Place) => void }) {
  const t = useWords()
  const layout = useLayout()
  const { fontScale } = useWindowDimensions()
  const words = fontScale <= WORDS_UNTIL && !layout.short
  const label = (place: Place) => t.tabs[place]
  const icon = (place: Place, name: IconName, color: string, size: number) => (place === 'you' ? <Face size={size + 2} ring={color} /> : <Icon name={name} size={size} color={color} />)

  if (layout.wide) {
    const items: Item[] = TOP.map((place) => {
      const name = PLACES.find((p) => p.place === place)!.icon
      const sign = place === 'search' || place === 'you'
      return {
        place,
        label: label(place),
        cell: (color) => (
          <View style={[styles.cell, sign ? styles.sign : styles.name]}>
            {sign ? (
              icon(place, name, color, place === 'you' ? 32 : 22)
            ) : (
              <Txt variant="label" color={color} numberOfLines={1} maxFontSizeMultiplier={1.2}>
                {label(place)}
              </Txt>
            )}
          </View>
        ),
      }
    })
    return (
      <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>
        <View pointerEvents="none" style={[styles.topShade, { height: layout.barTop + BAR + 60, backgroundImage: fade('to top', 0, 100, 0.55) }]} />
        <View pointerEvents="none" style={[styles.brand, { left: layout.left, top: layout.barTop }]}>
          <Mark size={30} />
        </View>
        <View pointerEvents="box-none" style={[styles.top, { top: layout.barTop }]}>
          <Capsule items={items} here={here} onChoose={onChoose} />
        </View>
      </View>
    )
  }

  const height = layout.short ? 48 : BAR
  const width = Math.min(MAX_WIDTH, layout.width - layout.insets.left - layout.insets.right - (layout.short ? 200 : 32))
  const each = Math.floor((width - 2 * PAD) / PLACES.length)
  const items: Item[] = PLACES.map(({ place, icon: name }) => ({
    place,
    label: label(place),
    cell: (color) => (
      <View style={[styles.cell, { width: each, height: height - 2 * PAD, gap: 2 }]}>
        {icon(place, name, color, words ? 22 : 25)}
        {words && (
          <Txt color={color} numberOfLines={1} maxFontSizeMultiplier={WORDS_UNTIL} style={styles.word}>
            {label(place)}
          </Txt>
        )}
      </View>
    ),
  }))
  return (
    <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>
      <View pointerEvents="none" style={[styles.footShade, { height: layout.barBottom + height + 44, backgroundImage: fade('to bottom', 0, 100, 0.8) }]} />
      <View pointerEvents="box-none" style={[styles.foot, { bottom: layout.barBottom }]}>
        <Capsule items={items} here={here} onChoose={onChoose} height={height} each={each} />
      </View>
    </View>
  )
}

/** `each`: every cell's width, where they're alike; otherwise each is as wide as its word. */
function Capsule({ items, here, onChoose, height = BAR - 6, each }: { items: Item[]; here: Place; onChoose: (place: Place) => void; height?: number; each?: number }) {
  const still = useReducedMotion()
  // The cells' places, on both sides: a shared value just set isn't there yet to be read back.
  const [at] = useState(() => new Map<Place, { x: number; width: number }>())
  const boxes = useSharedValue<{ place: Place; x: number; width: number }[]>([])
  // Where the shape has stood already, so it glides from there; empty until it's first laid out.
  const [stood] = useState(() => new Set<Place>())
  const x = useSharedValue(-1)
  const span = useSharedValue(each ?? 0)
  const held = useSharedValue(false)
  const over = useSharedValue<Place>(here)

  const settle = (place: Place) => {
    const box = at.get(place)
    if (!box) return
    // Where it belongs with the first layout and when the window changes; from then on it glides.
    const placed = stood.size > 0 && !still
    stood.add(place)
    over.set(place)
    x.set(placed ? withSpring(box.x, SPRING) : box.x)
    if (!each) span.set(placed ? withSpring(box.width, SPRING) : box.width)
  }
  useEffect(() => settle(here))

  const choose = (place: Place) => {
    if (place !== here) haptic.selection()
    onChoose(place)
  }
  const settleHere = () => settle(here)
  const tick = () => haptic.selection()
  // Held down on a place it follows the finger; let go, that's the place chosen.
  const drag = Gesture.Pan()
    .activeOffsetX([-8, 8])
    .failOffsetY([-18, 18])
    .onStart(() => {
      held.set(true)
    })
    .onUpdate((e) => {
      const all = boxes.get()
      const first = all[0]
      const last = all[all.length - 1]
      if (!first || !last) return
      x.set(withTiming(Math.min(last.x + last.width - span.get(), Math.max(first.x, e.x - PAD - span.get() / 2)), { duration: 60 }))
      const under = all.find((b) => e.x - PAD < b.x + b.width) ?? last
      if (under.place === over.get()) return
      over.set(under.place)
      if (!each) span.set(withTiming(under.width, QUICK))
      runOnJS(tick)()
    })
    .onFinalize((_, success) => {
      if (!held.get()) return
      held.set(false)
      if (success && over.get() !== here) runOnJS(onChoose)(over.get())
      else runOnJS(settleHere)()
    })

  const place = useAnimatedStyle(() => ({ opacity: x.get() < 0 ? 0 : 1, transform: [{ translateX: x.get() }] }))
  // Only where the words differ in width: it lays the shape out again with every frame.
  const wide = useAnimatedStyle(() => (each ? {} : { width: span.get() }), [each])
  const under = useAnimatedStyle(() => ({ transform: [{ translateX: -x.get() }] }))
  const inner = height - 2 * PAD

  return (
    <GestureDetector gesture={drag}>
      <View accessibilityRole="tablist" style={[styles.capsule, { borderRadius: height / 2, height }]}>
        <Glass radius={height / 2} />
        <View style={{ flexDirection: 'row' }}>
          {items.map((item) => (
            <Pressable
              key={item.place}
              accessibilityRole="tab"
              accessibilityLabel={item.label}
              accessibilityState={{ selected: item.place === here }}
              accessibilityShowsLargeContentViewer
              accessibilityLargeContentTitle={item.label}
              onLayout={(e) => {
                const box = e.nativeEvent.layout
                const was = at.get(item.place)
                at.set(item.place, { x: box.x, width: box.width })
                boxes.set([...at].map(([place, b]) => ({ place, ...b })).sort((a, b) => a.x - b.x))
                if (item.place !== here) return
                if (was && was.x !== box.x) stood.clear()
                settle(here)
              }}
              onPress={() => choose(item.place)}
            >
              {item.cell(colors.soft)}
            </Pressable>
          ))}
          <Animated.View {...HIDDEN} pointerEvents="none" style={[styles.lit, { height: inner, borderRadius: inner / 2 }, !!each && { width: each }, place, wide]}>
            <Animated.View style={[styles.under, under]}>
              {items.map((item) => (
                <View key={item.place}>{item.cell('#000')}</View>
              ))}
            </Animated.View>
          </Animated.View>
        </View>
      </View>
    </GestureDetector>
  )
}

/** The second capsule says nothing the first doesn't. */
const HIDDEN = { accessibilityElementsHidden: true, importantForAccessibility: 'no-hide-descendants' } as const

const styles = StyleSheet.create({
  footShade: { position: 'absolute', left: 0, right: 0, bottom: 0 },
  topShade: { position: 'absolute', left: 0, right: 0, top: 0 },
  foot: { position: 'absolute', left: 0, right: 0, alignItems: 'center' },
  top: { position: 'absolute', left: 0, right: 0, alignItems: 'center' },
  brand: { position: 'absolute', height: BAR - 6, justifyContent: 'center' },
  capsule: { padding: PAD, borderCurve: 'continuous', boxShadow: '0 10px 30px rgba(0,0,0,0.4)' },
  cell: { alignItems: 'center', justifyContent: 'center' },
  sign: { width: BAR - 16, height: BAR - 16 },
  name: { height: BAR - 16, paddingHorizontal: 20 },
  word: { fontFamily: 'LichtSans-Medium', fontSize: 10.5, lineHeight: 13 },
  lit: { position: 'absolute', left: 0, top: 0, overflow: 'hidden', borderCurve: 'continuous', backgroundColor: colors.foreground },
  // As wide as all the names, whatever the shape over it: they mustn't wrap or squeeze.
  under: { position: 'absolute', left: 0, top: 0, width: 2000, flexDirection: 'row' },
})
