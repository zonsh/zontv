import type { BaseItemDto } from '@jellyfin/sdk/lib/generated-client/models'
import { idOf, SEARCH_DEBOUNCE_MS, SEARCH_MIN_LENGTH, searchResults } from '@zontv/core'
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { AccessibilityInfo, FlatList, Pressable, StyleSheet, TextInput, TVFocusGuideView, View, type TextInputInstance } from 'react-native'
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated'
import { BillboardArt } from '../components/Billboard'
import { Button, Loading } from '../components/Button'
import { Card } from '../components/Card'
import { SIZES, useRowFocus } from '../components/cards'
import { Failure } from '../components/Notice'
import { Txt } from '../components/Txt'
import type { Attach } from '../lib/focus'
import { useSearchIndex, useSearchRelations } from '../lib/library'
import { titleParams, useGo } from '../lib/navigation'
import { useSettled } from '../lib/useSettled'
import { useWords } from '../lib/words'
import { colors, GUTTER, QUICK } from '../theme'

/** The letters, six to a line, as on every TV's search: umlauts and digits included. */
const KEYS = ['abcdef', 'ghijkl', 'mnopqr', 'stuvwx', 'yzäöüß', '123456', "7890-'"].map((line) => [...line])
const KEY = 72
const COLUMNS = 5
const GAP = 24

/**
 * Search: letters for the remote on the left, posters on the right, found on the Apple TV itself
 * as the term grows (core's searchResults). `entry`: where the focus comes in from the menu.
 * The last key brings tvOS's own keyboard, for
 * dictation and for typing on an iPhone.
 */
export function Search({ entry }: { entry: Attach }) {
  const t = useWords()
  const go = useGo()
  const [term, setTerm] = useState('')
  const field = useRef<TextInputInstance>(null)
  const asked = useSettled(term.trim(), SEARCH_DEBOUNCE_MS)
  const typed = asked.length >= SEARCH_MIN_LENGTH
  const titles = useSearchIndex()
  const relations = useSearchRelations(typed && !!titles.data)
  const found = useMemo(() => {
    if (!typed || !titles.data) return []
    const { named, related } = searchResults(asked, titles.data, relations.data)
    return [...named, ...related]
  }, [asked, typed, titles.data, relations.data])
  const waiting = typed && (titles.isPending || (!found.length && relations.isPending && relations.fetchStatus === 'fetching'))
  const [picked, setPicked] = useState<BaseItemDto>()
  const ground = useSettled(picked && found.includes(picked) ? picked : found[0], 200)
  useEffect(() => {
    if (typed && !waiting) AccessibilityInfo.announceForAccessibility(found.length ? t.search.foundFor(found.length, asked) : t.search.nothing(asked))
  }, [typed, waiting, found.length, asked, t])

  const open = useCallback((item: BaseItemDto) => go.navigate('Title', titleParams(item)), [go])
  const focus = useRowFocus()
  const renderItem = useCallback(
    ({ item }: { item: BaseItemDto }) => (
      <View scrollSnapOffset={40}>
        <Card item={item} shape="poster" row={focus} onFocus={setPicked} onPress={open} />
      </View>
    ),
    [focus, open],
  )

  return (
    <View style={StyleSheet.absoluteFill}>
      <BillboardArt item={ground} />
      <View style={styles.veil} />
      <View style={styles.page}>
        <TVFocusGuideView autoFocus style={styles.keys}>
          <Txt variant="display" numberOfLines={1} color={term ? colors.foreground : colors.muted} accessibilityLiveRegion="polite" style={{ height: 100 }}>
            {term || t.nav.search}
          </Txt>
          {KEYS.map((line, i) => (
            <View key={line.join('')} style={styles.line}>
              {line.map((letter, j) => (
                <Key key={letter} attach={i || j ? undefined : entry} label={letter} onPress={() => setTerm((now) => now + letter)} />
              ))}
            </View>
          ))}
          <View style={[styles.line, styles.words]}>
            <Button wide label={t.search.space} onPress={() => setTerm((now) => `${now} `)} />
            <Button wide label={t.search.erase} onPress={() => setTerm((now) => now.slice(0, -1))} />
          </View>
          <View style={[styles.line, styles.words]}>
            <Button wide label={t.search.clear} onPress={() => setTerm('')} />
            <Button wide label={t.search.keyboard} onPress={() => field.current?.focus()} />
          </View>
          {/* Never seen: it only brings the system's keyboard. */}
          <TextInput ref={field} focusable={false} value={term} onChangeText={setTerm} autoCorrect={false} returnKeyType="search" aria-hidden style={styles.unseen} />
        </TVFocusGuideView>
        <View style={{ flex: 1 }}>
          {titles.isError && !titles.data ? (
            <Failure title={t.errors.other} error={titles.error} onRetry={() => void titles.refetch()} />
          ) : !typed ? (
            <Hint>{t.search.hint}</Hint>
          ) : waiting ? (
            <Loading label={t.player.loading} />
          ) : !found.length ? (
            <Hint title={t.search.nothing(asked)}>{t.search.nothingHint}</Hint>
          ) : (
            <>
              {/* The one under the focus by name, as a poster may not say it. */}
              <Txt variant="row" numberOfLines={1} style={styles.named}>
                {picked && found.includes(picked) ? [picked.Name, picked.ProductionYear].filter(Boolean).join('  ·  ') : t.search.found(found.length)}
              </Txt>
              <FlatList
                data={found}
                keyExtractor={idOf}
                numColumns={COLUMNS}
                renderItem={renderItem}
                snapToAlignment="item"
                showsVerticalScrollIndicator={false}
                columnWrapperStyle={{ gap: GAP }}
                contentContainerStyle={styles.results}
              />
            </>
          )}
        </View>
      </View>
    </View>
  )
}

function Hint({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <View style={{ paddingTop: 200, gap: 14 }}>
      {title && <Txt variant="heading">{title}</Txt>}
      <Txt color={colors.soft}>{children}</Txt>
    </View>
  )
}

/** A letter: just the letter, on a white round of its own under the focus. The one left goes dark at once, or a trail lights up behind. */
function Key({ label, attach, onPress }: { label: string; attach?: Attach; onPress: () => void }) {
  const lit = useSharedValue(0)
  const round = useAnimatedStyle(() => ({ opacity: lit.get() }))
  const light = useAnimatedStyle(() => ({ opacity: 1 - lit.get() }))
  return (
    <Pressable
      ref={attach}
      accessibilityRole="keyboardkey"
      accessibilityLabel={label}
      tvParallaxProperties={{ enabled: false }}
      onFocus={() => lit.set(withTiming(1, { ...QUICK, duration: 90 }))}
      onBlur={() => lit.set(0)}
      onPress={onPress}
      style={styles.key}
    >
      <Animated.View style={[StyleSheet.absoluteFill, styles.round, round]} />
      <Animated.View style={[StyleSheet.absoluteFill, styles.key, light]}>
        <Txt variant="row" color={colors.soft}>
          {label}
        </Txt>
      </Animated.View>
      <Animated.View style={[StyleSheet.absoluteFill, styles.key, round]}>
        <Txt variant="row" color={colors.background}>
          {label}
        </Txt>
      </Animated.View>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  veil: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(0,0,0,0.55)' },
  page: { flex: 1, flexDirection: 'row', gap: 90, paddingTop: 150, paddingLeft: GUTTER, paddingRight: GUTTER },
  keys: { width: 6 * KEY + 5 * 6, gap: 6 },
  line: { flexDirection: 'row', gap: 6 },
  words: { gap: 14, marginTop: 10 },
  key: { width: KEY, height: KEY, alignItems: 'center', justifyContent: 'center' },
  round: { borderRadius: KEY / 2, backgroundColor: colors.foreground },
  unseen: { position: 'absolute', width: 1, height: 1, opacity: 0 },
  named: { height: 60, paddingLeft: 30 },
  results: { paddingTop: 40, paddingHorizontal: 30, paddingBottom: 1080 - 150 - 60 - 40 - SIZES.poster.height, gap: 44 },
})
