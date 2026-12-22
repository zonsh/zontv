import type { BaseItemDto } from '@jellyfin/sdk/lib/generated-client/models'
import { canonicalGenre, episodeCode, titleFacts } from '@zontv/core'
import { Image } from 'expo-image'
import { useEffect, useState } from 'react'
import { StyleSheet, View } from 'react-native'
import Animated, { Easing, FadeInDown, FadeOut, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated'
import Svg, { Defs, LinearGradient, RadialGradient, Rect, Stop } from 'react-native-svg'
import { artwork } from '../lib/library'
import { useWords } from '../lib/words'
import { colors, SCREEN } from '../theme'
import { Icon } from './Icon'
import { Txt } from './Txt'

/**
 * The art behind a page, one title's melting into the next's: expo-image keeps the last picture
 * until the new one is there, so the screen never goes black. It drifts, barely, so a page at
 * rest is still alive; not for who asked the Apple TV for less motion.
 */
export function BillboardArt({ item }: { item: BaseItemDto | undefined }) {
  const still = useReducedMotion()
  const drift = useSharedValue(0)
  useEffect(() => {
    if (!still) drift.set(withRepeat(withTiming(1, { duration: 28_000, easing: Easing.inOut(Easing.sin) }), -1, true))
  }, [still, drift])
  const moved = useAnimatedStyle(() => ({ transform: [{ scale: 1.01 + drift.get() * 0.045 }, { translateX: drift.get() * -14 }] }))
  // Asked at the screen's own density: a 4K Apple TV shows a 4K picture, where there is one.
  const image = item && (artwork(item, 'backdrop', SCREEN.width) ?? artwork(item, 'landscape', SCREEN.width))
  return (
    <View aria-hidden pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Animated.View style={[StyleSheet.absoluteFill, moved]}>
        <Image
          source={image?.uri}
          placeholder={image?.blurhash ? { blurhash: image.blurhash } : undefined}
          placeholderContentFit="cover"
          contentFit="cover"
          transition={{ duration: 700, effect: 'cross-dissolve', timing: 'ease-in-out' }}
          style={StyleSheet.absoluteFill}
        />
      </Animated.View>
      <Shade />
    </View>
  )
}

/** Eased at both ends: a straight fade shows where it begins, as a line across a bright picture. */
const FOOT = [
  [0.34, 0],
  [0.44, 0.06],
  [0.54, 0.22],
  [0.64, 0.48],
  [0.74, 0.72],
  [0.86, 0.88],
  [1, 0.96],
] as const

/** Dark only round the words, and at the foot where the rows are: the rest of the picture stays clear (the web's SHADE). */
function Shade() {
  return (
    <Svg width={SCREEN.width} height={SCREEN.height} style={StyleSheet.absoluteFill}>
      <Defs>
        <RadialGradient id="words" gradientUnits="userSpaceOnUse" cx={0} cy={390} rx={1500} ry={780} fx={0} fy={390}>
          <Stop offset="0" stopColor="#000" stopOpacity={0.88} />
          <Stop offset="0.34" stopColor="#000" stopOpacity={0.8} />
          <Stop offset="0.56" stopColor="#000" stopOpacity={0.62} />
          <Stop offset="0.75" stopColor="#000" stopOpacity={0.34} />
          <Stop offset="0.9" stopColor="#000" stopOpacity={0.12} />
          <Stop offset="1" stopColor="#000" stopOpacity={0} />
        </RadialGradient>
        <LinearGradient id="foot" x1="0" y1="0" x2="0" y2="1">
          {FOOT.map(([offset, opacity]) => (
            <Stop key={offset} offset={offset} stopColor="#000" stopOpacity={opacity} />
          ))}
        </LinearGradient>
      </Defs>
      <Rect width={SCREEN.width} height={SCREEN.height} fill="url(#words)" />
      <Rect width={SCREEN.width} height={SCREEN.height} fill="url(#foot)" />
    </Svg>
  )
}

/** The logos the server listed but couldn't send, so each isn't tried again at every pass. */
const unsent = new Set<string>()

/** A title's logo, else its name. */
function Name({ item }: { item: BaseItemDto }) {
  const logo = artwork(item, 'logo', 560)
  const [, setFailed] = useState<string>()
  const name = (item.Type === 'Episode' ? item.SeriesName : item.Name) ?? ''
  if (!logo || unsent.has(logo.uri))
    return (
      <Txt variant="display" numberOfLines={2} style={{ maxWidth: 880 }}>
        {name}
      </Txt>
    )
  return (
    <Image
      source={logo.uri}
      accessibilityLabel={name}
      contentFit="contain"
      contentPosition="bottom left"
      onError={() => {
        unsent.add(logo.uri)
        setFailed(logo.uri)
      }}
      style={{ width: 560, height: 150 }}
    />
  )
}

/** Year, age rating, length, score and genres, in one quiet line. */
function Facts({ item }: { item: BaseItemDto }) {
  const t = useWords()
  const { year, fsk, officialRating, length, score } = titleFacts(item, t)
  const genres = [...new Set((item.Genres ?? []).map(canonicalGenre))].slice(0, 3).map((g) => t.genres[g] ?? g)
  const facts = [year, fsk != null ? `FSK ${fsk}` : officialRating, length].filter((f): f is string => !!f)
  return (
    <View style={styles.facts}>
      {facts.map((fact) => (
        <Txt key={fact} variant="label" color={colors.soft}>
          {fact}
        </Txt>
      ))}
      {score && (
        <View style={styles.score} accessible accessibilityLabel={`${t.title.rating} ${score}`}>
          <Icon name="star" solid size={22} color={colors.star} />
          <Txt variant="label" color={colors.soft}>
            {score}
          </Txt>
        </View>
      )}
      {!!genres.length && <Txt color={colors.muted}>{genres.join(' · ')}</Txt>}
    </View>
  )
}

/** A title at a glance: its logo or name, for an episode which one, the facts and the story, rising in over the last one's. */
export function TitleInfo({ item }: { item: BaseItemDto }) {
  const t = useWords()
  const code = item.Type === 'Episode' ? episodeCode(item, t) : undefined
  return (
    <Animated.View key={item.Id} entering={FadeInDown.delay(90).duration(420).withInitialValues({ transform: [{ translateY: 14 }] })} exiting={FadeOut.duration(110)} style={styles.info}>
      <Name item={item} />
      {item.Type === 'Episode' && (
        <Txt variant="title" numberOfLines={1}>
          {[code, item.Name].filter(Boolean).join('   ')}
        </Txt>
      )}
      <Facts item={item} />
      {!!item.Overview && (
        <Txt color={colors.soft} numberOfLines={3} style={{ maxWidth: 800 }}>
          {item.Overview}
        </Txt>
      )}
    </Animated.View>
  )
}

const styles = StyleSheet.create({
  info: { gap: 18, alignItems: 'flex-start' },
  facts: { flexDirection: 'row', alignItems: 'center', gap: 22 },
  score: { flexDirection: 'row', alignItems: 'center', gap: 8 },
})
