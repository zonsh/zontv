import type { BaseItemDto } from '@jellyfin/sdk/lib/generated-client/models'
import { displayTitle, episodeCode, idOf, isolated, progressPercent, runtime } from '@zontv/core'
import { Image } from 'expo-image'
import { LinearGradient } from 'expo-linear-gradient'
import { memo } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated'
import { useRememberFocus } from '../lib/focus'
import { artwork } from '../lib/library'
import { useWords } from '../lib/words'
import { colors, QUICK, RADIUS } from '../theme'
import { EPISODE_WORDS, SIZES, type CardShape, type RowFocus } from './cards'
import { Icon } from './Icon'
import { Txt } from './Txt'

/**
 * How the focused card lifts: UIKit grows it, in step with the focus's own movement, and shifts it
 * a little under the finger on the remote. Only the picture is in it, so no text is ever scaled.
 */
const LIFT = { enabled: true, magnification: 1.14, pressMagnification: 1.07, pressDuration: 0.24, shiftDistanceX: 5, shiftDistanceY: 5 }

/**
 * A title's card, as tvOS has them: under the focus the picture comes forward, ringed in white
 * with a deep shadow and a soft light across its top, and the rest of its row steps back (`row`,
 * shared by its cards). All of it runs on the UI thread; nothing draws again in React.
 */
export const Card = memo(function Card({
  item,
  shape,
  row,
  preferred,
  onFocus,
  onPress,
}: {
  item: BaseItemDto
  shape: CardShape
  row: RowFocus
  preferred?: boolean
  onFocus: (item: BaseItemDto) => void
  onPress: (item: BaseItemDto) => void
}) {
  const t = useWords()
  const size = SIZES[shape]
  const poster = shape === 'poster'
  const image = artwork(item, poster ? 'poster' : 'landscape', size.width * LIFT.magnification)
  const progress = item.UserData?.Played ? undefined : progressPercent(item)
  const lit = useSharedValue(0)
  const { attach, remember, preferred: wanted } = useRememberFocus({ preferred })
  const forward = useAnimatedStyle(() => ({ shadowOpacity: 0.3 + lit.get() * 0.45, shadowRadius: 10 + lit.get() * 24, shadowOffset: { width: 0, height: 8 + lit.get() * 22 } }))
  const light = useAnimatedStyle(() => ({ opacity: lit.get() }))
  const back = useAnimatedStyle(() => ({ opacity: 0.4 * row.dim.get() * (1 - lit.get()) }))
  const name = shape === 'episode' ? [episodeCode(item, t), item.Name].filter(Boolean).join(' ') : displayTitle(item)

  return (
    <View style={{ width: size.width }}>
      <Pressable
        ref={attach}
        accessibilityRole="button"
        accessibilityLabel={name}
        hasTVPreferredFocus={wanted}
        tvParallaxProperties={LIFT}
        onFocus={() => {
          lit.set(withTiming(1, QUICK))
          row.take(idOf(item))
          remember()
          onFocus(item)
        }}
        onBlur={() => {
          lit.set(withTiming(0, QUICK))
          row.leave(idOf(item))
        }}
        onPress={() => onPress(item)}
        style={size}
      >
        <Animated.View style={[styles.shadow, forward]}>
          <View style={styles.art}>
            {image ? (
              <Image source={image.uri} placeholder={image.blurhash ? { blurhash: image.blurhash } : undefined} placeholderContentFit="cover" contentFit="cover" transition={200} recyclingKey={item.Id} style={StyleSheet.absoluteFill} />
            ) : (
              <View style={styles.noArt}>
                <Icon name="film" size={48} color={colors.muted} />
              </View>
            )}
            {item.UserData?.Played && (
              <View style={styles.seen}>
                <Icon name="check" size={20} />
              </View>
            )}
            {progress !== undefined && (
              <View style={styles.track}>
                <View style={[styles.bar, { width: `${progress}%` }]} />
              </View>
            )}
            <Animated.View style={[StyleSheet.absoluteFill, light]}>
              <LinearGradient colors={['rgba(255,255,255,0.24)', 'rgba(255,255,255,0)']} start={{ x: 0.2, y: 0 }} end={{ x: 0.5, y: 0.55 }} style={StyleSheet.absoluteFill} />
            </Animated.View>
            <Animated.View style={[StyleSheet.absoluteFill, styles.black, back]} />
          </View>
          <Animated.View style={[StyleSheet.absoluteFill, styles.ring, light]} />
        </Animated.View>
      </Pressable>
      {shape === 'episode' && (
        // Under the still rather than on it: on it, the words would grow with the picture.
        <View aria-hidden style={styles.words}>
          <Txt variant="title" numberOfLines={1}>
            {item.IndexNumber != null ? `${item.IndexNumber}. ` : ''}
            {isolated(item.Name ?? '')}
          </Txt>
          <Txt variant="small" color={colors.muted} numberOfLines={1}>
            {[runtime(item.RunTimeTicks, t), item.Overview].filter(Boolean).join(' · ')}
          </Txt>
        </View>
      )}
    </View>
  )
})

const styles = StyleSheet.create({
  shadow: { flex: 1, borderRadius: RADIUS, backgroundColor: colors.card, shadowColor: '#000' },
  art: { flex: 1, borderRadius: RADIUS, overflow: 'hidden', backgroundColor: colors.card },
  noArt: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  ring: { borderRadius: RADIUS, borderWidth: 3, borderColor: colors.foreground },
  black: { backgroundColor: '#000' },
  seen: { position: 'absolute', top: 10, right: 10, width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.7)' },
  track: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 6, backgroundColor: 'rgba(255,255,255,0.3)' },
  bar: { height: 6, backgroundColor: colors.foreground },
  words: { height: EPISODE_WORDS, paddingTop: 34, gap: 4 },
})
