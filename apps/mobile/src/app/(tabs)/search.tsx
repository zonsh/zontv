import type { BaseItemDto } from '@jellyfin/sdk/lib/generated-client/models'
import { Icon } from '@zonsh/ui-native'
import { idOf, SEARCH_DEBOUNCE_MS, SEARCH_MIN_LENGTH, searchResults, type Genre } from '@zontv/core'
import { useNavigation, useRouter } from 'expo-router'
import { memo, useEffect, useMemo, useRef, useState } from 'react'
import { Keyboard, Pressable, ScrollView, StyleSheet, TextInput, View, type TextInputInstance } from 'react-native'
import { Failure } from '../../components/Failure'
import { Loading } from '../../components/Loading'
import { Notice } from '../../components/Notice'
import { Cover } from '../../components/Picture'
import { PosterGrid } from '../../components/PosterGrid'
import { Txt } from '../../components/Txt'
import { useGenres, useSearchIndex, useSearchRelations } from '../../lib/library'
import { genreRoute } from '../../lib/routes'
import { useAnnounce } from '../../lib/useAnnounce'
import { useLayout } from '../../lib/useLayout'
import { useWords } from '../../lib/words'
import { colors, fade, fonts, RADIUS } from '../../theme'

/**
 * Films and shows by name, as the web's search: every title's name comes once, small, and the
 * search runs on the device as the term grows, forgiving spaces, punctuation and slips (core's
 * searchTitles). After them, titles the search is about without naming them: a studio, a keyword,
 * a rare word. With nothing typed, the genres to browse by.
 */
export default function Search() {
  const t = useWords()
  const layout = useLayout()
  const [term, setTerm] = useState('')
  // What's searched: the term once typing rests, cleared at once so the genres come straight back.
  const [rested, setRested] = useState('')
  useEffect(() => {
    const timer = setTimeout(() => setRested(term), SEARCH_DEBOUNCE_MS)
    return () => clearTimeout(timer)
  }, [term])
  const asked = (term ? rested : '').trim()
  const typed = asked.length >= SEARCH_MIN_LENGTH

  const titles = useSearchIndex()
  const relations = useSearchRelations(typed && !!titles.data)
  const results = useMemo(() => {
    if (!typed || !titles.data) return []
    const { named, related } = searchResults(asked, titles.data, relations.data)
    return [...named, ...related]
  }, [asked, typed, titles.data, relations.data])
  // Until the relations are in (or have failed), "nothing found" isn't known yet: a studio's
  // titles come only with them. Offline the query is paused, not failed: that counts as settled.
  const relatedPending = relations.isPending && relations.fetchStatus !== 'paused' && !relations.isError
  const settled = typed && !!titles.data && !relatedPending
  // Focus stays in the field: once a term's results settle, they're said, once (as on the web).
  useAnnounce(settled && results.length ? t.search.foundFor(results.length, asked) : undefined)

  // The menu's Search tapped again goes into the field.
  const field = useRef<TextInputInstance>(null)
  const navigation = useNavigation()
  useEffect(() => (navigation.addListener as (type: string, on: () => void) => () => void)('tabPress', () => navigation.isFocused() && field.current?.focus()), [navigation])

  const head = (
    <View style={{ paddingTop: layout.top + 8, paddingBottom: 14, paddingLeft: layout.left, paddingRight: layout.right }}>
      <View style={[styles.field, layout.tablet && { maxWidth: 560 }]}>
        <Icon name="search" size={20} color={colors.muted} />
        {/* Left to itself: its text set back from here would swallow letters typed meanwhile. */}
        <TextInput
          ref={field}
          onChangeText={setTerm}
          placeholder={t.search.placeholder}
          placeholderTextColor={colors.muted}
          accessibilityLabel={t.nav.search}
          accessibilityHint={t.search.hint}
          autoCorrect={false}
          autoCapitalize="none"
          returnKeyType="search"
          enterKeyHint="search"
          keyboardAppearance="dark"
          selectionColor={colors.foreground}
          maxFontSizeMultiplier={1.6}
          style={styles.input}
        />
        {!!term && (
          <Pressable accessibilityRole="button" accessibilityLabel={t.search.clear} hitSlop={12} onPress={() => (field.current?.clear(), setTerm(''))}>
            <Icon name="x-circle" size={20} color={colors.soft} />
          </Pressable>
        )}
      </View>
    </View>
  )
  const failed = titles.isError && !titles.data
  return (
    // The field stays put over what's found: moved into the list, it would lose the keyboard.
    <View style={{ flex: 1 }}>
      {head}
      {typed ? (
        <PosterGrid
          items={results}
          empty={
            failed ? (
              <Failure title={t.search.failed} error={titles.error} onRetry={() => void titles.refetch()} retrying={titles.isFetching} />
            ) : !settled ? (
              <Loading />
            ) : (
              <Notice icon="search-x" title={t.search.nothing(asked)} hint={t.search.nothingHint} top={40} />
            )
          }
        />
      ) : (
        <Genres titles={titles.data} />
      )}
    </View>
  )
}

/** The genres as tiles, the largest first, each with one of its titles' posters. */
const Genres = memo(function Genres({ titles }: { titles: BaseItemDto[] | undefined }) {
  const t = useWords()
  const router = useRouter()
  const layout = useLayout()
  const { data: genres, isPending } = useGenres()
  const largest = useMemo(() => [...(genres ?? [])].sort((a, b) => b.movies + b.shows - (a.movies + a.shows)), [genres])
  const posters = useMemo(() => {
    const byId = new Map(titles?.map((item) => [idOf(item), item]))
    // Each genre a poster of its own, as far as they go round.
    const used = new Set<string>()
    return new Map(
      largest.map((g) => {
        const id = g.sample?.find((i) => byId.has(i) && !used.has(i)) ?? g.sample?.find((i) => byId.has(i))
        if (id) used.add(id)
        return [g.name, id ? byId.get(id) : undefined]
      }),
    )
  }, [largest, titles])
  const gap = 12
  const columns = Math.max(2, Math.floor((layout.room + gap) / (layout.tablet ? 230 : 170)))
  const width = Math.floor((layout.room - (columns - 1) * gap) / columns)
  return (
    <ScrollView keyboardDismissMode="on-drag" keyboardShouldPersistTaps="handled" onScrollBeginDrag={Keyboard.dismiss} showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: layout.bottom }}>
      {!!largest.length && (
        <Txt variant="row" style={{ paddingLeft: layout.left, paddingTop: 6, paddingBottom: 14 }}>
          {t.search.genres}
        </Txt>
      )}
      {isPending && <Loading />}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap, paddingLeft: layout.left, paddingRight: layout.right }}>
        {largest.map((genre) => (
          <Tile key={genre.name} genre={genre} poster={posters.get(genre.name)} width={width} onPress={() => router.push(genreRoute(genre.name))} />
        ))}
      </View>
    </ScrollView>
  )
})

function Tile({ genre, poster, width, onPress }: { genre: Genre; poster: BaseItemDto | undefined; width: number; onPress: () => void }) {
  const t = useWords()
  const height = Math.max(92, width * 0.52)
  const picture = height * 1.1
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${t.genres[genre.name] ?? genre.name}, ${t.browse.titles(genre.movies + genre.shows)}`} onPress={onPress} style={({ pressed }) => [styles.tile, { width, minHeight: height }, pressed && { opacity: 0.7 }]}>
      {poster && (
        <View style={[styles.poster, { width: picture }]}>
          <View style={{ width: picture, height: picture * 1.5, marginTop: -picture * 0.12 }}>
            <Cover item={poster} shape="poster" width={picture} />
          </View>
          <View style={[StyleSheet.absoluteFill, { backgroundImage: fade('to left', 0, 100).replaceAll('rgba(0,0,0,', 'rgba(28,28,30,') }]} />
        </View>
      )}
      <Txt numberOfLines={2} style={styles.genre} maxFontSizeMultiplier={1.5}>
        {t.genres[genre.name] ?? genre.name}
      </Txt>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  field: { minHeight: 50, borderRadius: 25, borderCurve: 'continuous', flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 18, backgroundColor: colors.glass },
  input: { flex: 1, alignSelf: 'stretch', paddingVertical: 12, fontFamily: fonts.regular, fontSize: 17, color: colors.foreground },
  tile: { borderRadius: RADIUS + 4, borderCurve: 'continuous', overflow: 'hidden', backgroundColor: colors.card, justifyContent: 'flex-end', padding: 14 },
  poster: { position: 'absolute', top: 0, bottom: 0, right: 0, overflow: 'hidden' },
  genre: { fontFamily: fonts.heading, fontSize: 22, lineHeight: 25, letterSpacing: -0.3, maxWidth: '78%', textShadowColor: 'rgba(0,0,0,0.6)', textShadowRadius: 10 },
})
