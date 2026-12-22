import { BlurView } from 'expo-blur'
import { useEffect, useImperativeHandle, useRef, useState, type ReactNode, type Ref } from 'react'
import { Pressable, StyleSheet, TVFocusGuideView, View, type LayoutRectangle } from 'react-native'
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated'
import { sendFocus, type Host } from '../lib/focus'
import { useWords } from '../lib/words'
import { colors, GLIDE, GUTTER, QUICK } from '../theme'
import { Icon, Mark, type IconName } from './Icon'
import { Txt } from './Txt'

export type Place = 'search' | 'home' | 'shows' | 'movies' | 'myList' | 'settings'
const PLACES: { place: Place; icon?: IconName }[] = [{ place: 'search', icon: 'search' }, { place: 'home' }, { place: 'shows' }, { place: 'movies' }, { place: 'myList' }, { place: 'settings', icon: 'settings' }]

const HEIGHT = 64
const PAD = 6

export interface TopBarHandle {
  /** The focus onto a place's name. */
  focus: (place: Place) => void
}

/**
 * The menu: one glass capsule along the top, as the web's TV layout has it. The focus is a white
 * shape that glides along it, and inside that shape is a second capsule, white with dark names,
 * lying exactly over the first: a letter half under the edge is half dark, half light. Both are
 * moved on the UI thread, and no name is ever scaled.
 */
export function TopBar({ here, onChoose, onFocusChange, ref }: { here: Place; onChoose: (place: Place) => void; onFocusChange: (inside: boolean) => void; ref?: Ref<TopBarHandle> }) {
  const t = useWords()
  const at = useRef<Partial<Record<Place, LayoutRectangle>>>({})
  const [views, setViews] = useState<Partial<Record<Place, Host>>>({})
  const litX = useSharedValue(0)
  const litWidth = useSharedValue(0)
  const lit = useSharedValue(0)
  const hereX = useSharedValue(0)
  const hereWidth = useSharedValue(0)
  useImperativeHandle(ref, () => ({ focus: (place) => sendFocus(views[place]) }), [views])

  // Where the mark of the current place stands; it comes with the first layout, then glides.
  const stand = (place: Place) => {
    const box = at.current[place]
    if (!box) return
    const placed = hereWidth.get() > 0
    hereX.set(placed ? withTiming(box.x, GLIDE) : box.x)
    hereWidth.set(placed ? withTiming(box.width, GLIDE) : box.width)
  }
  // Wherever it was chosen from: Back goes to Home without a press here.
  useEffect(() => stand(here))
  const glide = (place: Place) => {
    const box = at.current[place]
    if (!box) return
    // Coming from the page it appears where it belongs; within the bar it glides there.
    const inside = lit.get() > 0.5
    litX.set(inside ? withTiming(box.x, GLIDE) : box.x)
    litWidth.set(inside ? withTiming(box.width, GLIDE) : box.width)
    lit.set(withTiming(1, QUICK))
  }

  const mark = useAnimatedStyle(() => ({ left: hereX.get(), width: hereWidth.get() }))
  const shape = useAnimatedStyle(() => ({ left: litX.get(), width: litWidth.get(), opacity: lit.get() }))
  const under = useAnimatedStyle(() => ({ transform: [{ translateX: -litX.get() }] }))

  const cell = (place: Place, icon: IconName | undefined, color: string): ReactNode => (icon ? <Icon name={icon} color={color} /> : <Txt variant="label" color={color}>{t.nav[place]}</Txt>)
  const current = views[here]
  return (
    <TVFocusGuideView
      destinations={current ? [current] : undefined}
      style={styles.bar}
      onFocusEnter={() => onFocusChange(true)}
      onFocusLeave={() => {
        lit.set(withTiming(0, QUICK))
        onFocusChange(false)
      }}
    >
      <View style={styles.mark}>
        <Mark size={42} />
      </View>
      <View accessibilityRole="tablist" style={styles.capsule}>
        <BlurView intensity={70} tint="dark" style={[StyleSheet.absoluteFill, styles.glass]} />
        <View style={styles.row}>
          <Animated.View style={[styles.shape, styles.here, mark]} />
          {PLACES.map(({ place, icon }) => (
            <Pressable
              key={place}
              ref={(view) => {
                if (view && views[place] !== view) setViews((all) => ({ ...all, [place]: view }))
              }}
              accessibilityRole="tab"
              accessibilityLabel={t.nav[place]}
              accessibilityState={{ selected: place === here }}
              tvParallaxProperties={{ enabled: false }}
              onLayout={(e) => {
                at.current[place] = e.nativeEvent.layout
                if (place === here) stand(place)
              }}
              onFocus={() => glide(place)}
              onPress={() => onChoose(place)}
              style={[styles.cell, !!icon && styles.square]}
            >
              {cell(place, icon, place === here ? colors.foreground : colors.soft)}
            </Pressable>
          ))}
          <Animated.View aria-hidden pointerEvents="none" style={[styles.shape, styles.lit, shape]}>
            <Animated.View style={[styles.under, under]}>
              {PLACES.map(({ place, icon }) => {
                return (
                  <View key={place} style={[styles.cell, !!icon && styles.square]}>
                    {cell(place, icon, colors.background)}
                  </View>
                )
              })}
            </Animated.View>
          </Animated.View>
        </View>
      </View>
    </TVFocusGuideView>
  )
}

const styles = StyleSheet.create({
  bar: { position: 'absolute', top: 0, left: 0, right: 0, height: 132, alignItems: 'center' },
  mark: { position: 'absolute', left: GUTTER, top: 28, height: HEIGHT + 2 * PAD, justifyContent: 'center' },
  capsule: { marginTop: 28, borderRadius: (HEIGHT + 2 * PAD) / 2, padding: PAD, shadowColor: '#000', shadowOpacity: 0.35, shadowRadius: 36, shadowOffset: { width: 0, height: 12 } },
  glass: { borderRadius: (HEIGHT + 2 * PAD) / 2, overflow: 'hidden', borderWidth: 1, borderColor: colors.line },
  row: { flexDirection: 'row' },
  cell: { height: HEIGHT, paddingHorizontal: 30, alignItems: 'center', justifyContent: 'center' },
  square: { width: HEIGHT, paddingHorizontal: 0 },
  shape: { position: 'absolute', top: 0, height: HEIGHT, borderRadius: HEIGHT / 2 },
  here: { backgroundColor: colors.glass },
  lit: { backgroundColor: colors.foreground, overflow: 'hidden' },
  // As wide as all the names, whatever the shape over it: they mustn't wrap or squeeze.
  under: { position: 'absolute', top: 0, left: 0, width: 1920, flexDirection: 'row' },
})
