import type { BaseItemDto } from '@jellyfin/sdk/lib/generated-client/models'
import { Icon } from '@zonsh/ui-native'
import { cardLine, displayTitle, episodeCode, progressPercent, timeLeft } from '@zontv/core'
import { memo } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'
import Svg, { Text as SvgText } from 'react-native-svg'
import { useWords } from '../lib/words'
import { colors, fonts, RADIUS } from '../theme'
import { Cover } from './Picture'
import { Solid } from './Solid'
import { Txt } from './Txt'

interface CardProps {
  item: BaseItemDto
  width: number
  onPress: (item: BaseItemDto) => void
  onMenu: (item: BaseItemDto) => void
}

/** How far into something, along its picture's foot. */
export function ProgressBar({ percent }: { percent: number }) {
  return (
    <View style={styles.track}>
      <View style={[styles.bar, { width: `${percent}%` }]} />
    </View>
  )
}

/** What a screen reader hears of a card, its place in a Top 10 first. */
function useSpoken(item: BaseItemDto, rank?: number) {
  const t = useWords()
  const percent = item.UserData?.Played ? undefined : progressPercent(item)
  return [rank && `${rank}`, displayTitle(item), cardLine(item, t), item.UserData?.Played ? t.title.watched : percent !== undefined && t.title.percentWatched(Math.round(percent))].filter(Boolean).join(', ')
}

/** Pressed, the picture dims a little; held, what can be done with the title opens. Nothing moves or scales. */
function Press({ item, onPress, onMenu, spoken, children }: Omit<CardProps, 'width'> & { spoken: string; children: React.ReactNode }) {
  const t = useWords()
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={spoken}
      accessibilityActions={[{ name: 'menu', label: t.title.more }]}
      onAccessibilityAction={() => onMenu(item)}
      onPress={() => onPress(item)}
      onLongPress={() => onMenu(item)}
      style={({ pressed }) => pressed && { opacity: 0.7 }}
    >
      {children}
    </Pressable>
  )
}

/** A title by its poster, which carries its name. */
export const PosterCard = memo(function PosterCard({ item, width, ...on }: CardProps) {
  const progress = item.UserData?.Played ? undefined : progressPercent(item)
  return (
    <Press item={item} spoken={useSpoken(item)} {...on}>
      <View style={[styles.art, { width, height: width * 1.5 }]}>
        <Cover item={item} shape="poster" width={width} />
        {item.UserData?.Played && (
          <View style={styles.seen}>
            <Icon name="check" size={13} color={colors.foreground} />
          </View>
        )}
        {progress !== undefined && <ProgressBar percent={progress} />}
        <View style={styles.edge} />
      </View>
    </Press>
  )
})

/** A title by a wide picture, its name under it: what's new. */
export const WideCard = memo(function WideCard({ item, width, ...on }: CardProps) {
  const t = useWords()
  const line = cardLine(item, t)
  return (
    <Press item={item} spoken={useSpoken(item)} {...on}>
      <View style={{ width, gap: 8 }}>
        <View style={[styles.art, { width, height: (width * 9) / 16 }]}>
          <Cover item={item} shape="landscape" width={width} />
          {item.UserData?.Played && (
            <View style={styles.seen}>
              <Icon name="check" size={13} color={colors.foreground} />
            </View>
          )}
          <View style={styles.edge} />
        </View>
        <View>
          <Txt variant="title" numberOfLines={1} style={styles.name}>
            {displayTitle(item)}
          </Txt>
          {!!line && (
            <Txt variant="small" color={colors.muted} numberOfLines={1}>
              {line}
            </Txt>
          )}
        </View>
      </View>
    </Press>
  )
})

/** Something being watched: a press goes on with it; which episode and how long is left stand under it, and the dots open the rest. */
export const ContinueCard = memo(function ContinueCard({ item, width, ...on }: CardProps) {
  const t = useWords()
  const left = timeLeft(item, t)
  const code = item.Type === 'Episode' ? episodeCode(item, t) : undefined
  const progress = progressPercent(item)
  return (
    <View style={{ width, gap: 8 }}>
      <Press item={item} spoken={[useSpoken(item), left].filter(Boolean).join(', ')} {...on}>
        <View style={[styles.art, { width, height: (width * 9) / 16 }]}>
          <Cover item={item} shape="landscape" width={width} />
          <View style={styles.play}>
            <Solid name="play" size={18} />
          </View>
          {progress !== undefined && <ProgressBar percent={progress} />}
          <View style={styles.edge} />
        </View>
      </Press>
      <View style={styles.under}>
        <View style={{ flex: 1 }}>
          <Txt variant="title" numberOfLines={1} style={styles.name}>
            {displayTitle(item)}
          </Txt>
          <Txt variant="small" color={colors.muted} numberOfLines={1}>
            {[code, left ?? (code ? item.Name : item.ProductionYear)].filter(Boolean).join(' · ')}
          </Txt>
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel={`${t.title.more}, ${displayTitle(item)}`} hitSlop={10} onPress={() => on.onMenu(item)} style={({ pressed }) => [styles.dots, pressed && { opacity: 0.5 }]}>
          <Icon name="more" size={20} color={colors.soft} />
        </Pressable>
      </View>
    </View>
  )
})

/** A place in a Top 10: its number, large and drawn in outline, with the poster leaning on it. `width`: the poster's. */
export const RankedCard = memo(function RankedCard({ item, width, rank, ...on }: CardProps & { rank: number }) {
  const height = width * 1.5
  const wide = rank >= 10
  const number = width * (wide ? 1.02 : 0.62)
  // Two figures side by side, clear of each other, in the room one large one has.
  const size = width * (wide ? 1 : 1.18)
  return (
    <Press item={item} spoken={useSpoken(item, rank)} {...on}>
      <View style={{ flexDirection: 'row', height }}>
        <Svg width={number} height={height} style={{ marginRight: -width * 0.1 }}>
          <SvgText x={number} y={height - 3} textAnchor="end" fontFamily={fonts.medium} fontSize={size} fill="#0b0b0c" stroke="rgba(245,245,244,0.7)" strokeWidth={2.5}>
            {rank}
          </SvgText>
        </Svg>
        <View style={[styles.art, { width, height }]}>
          <Cover item={item} shape="poster" width={width} />
          <View style={styles.edge} />
        </View>
      </View>
    </Press>
  )
})
const styles = StyleSheet.create({
  art: { borderRadius: RADIUS, borderCurve: 'continuous', overflow: 'hidden', backgroundColor: colors.card },
  // A hairline inside the picture, so a dark one keeps its shape on the black.
  edge: { ...StyleSheet.absoluteFill, borderRadius: RADIUS, borderCurve: 'continuous', borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(255,255,255,0.16)' },
  name: { fontSize: 15, lineHeight: 20 },
  under: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  dots: { paddingTop: 2 },
  // In the middle: a thumb has its title at the foot.
  play: { position: 'absolute', left: '50%', top: '50%', width: 42, height: 42, marginLeft: -21, marginTop: -21, borderRadius: 21, paddingLeft: 2, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.5)' },
  seen: { position: 'absolute', top: 7, right: 7, width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.7)' },
  track: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 4, backgroundColor: 'rgba(255,255,255,0.32)' },
  bar: { height: 4, backgroundColor: colors.foreground },
})
