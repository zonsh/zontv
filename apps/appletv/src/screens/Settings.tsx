import { SubtitlePlaybackMode as Mode } from '@jellyfin/sdk/lib/generated-client/models'
import { useQueryClient } from '@tanstack/react-query'
import { bcp47, isProfileLanguage, LANGUAGE_CODES, languageDisplayName, prefChanges } from '@zontv/core'
import Constants from 'expo-constants'
import { useState } from 'react'
import { ScrollView, StyleSheet, TVFocusGuideView, View } from 'react-native'
import Animated, { FadeIn, FadeInRight } from 'react-native-reanimated'
import { ListRow, Sheet } from '../components/ListRow'
import { Txt } from '../components/Txt'
import { sendFocus, type Attach, type Host } from '../lib/focus'
import { saveConfiguration, savePrefs, useMe, usePrefs } from '../lib/library'
import { useBack, useGo } from '../lib/navigation'
import { setProfileLanguage, signOut, useSession } from '../lib/session'
import { useWords } from '../lib/words'
import { colors, GUTTER } from '../theme'

/** No preferred language: the title's own default track. */
const ANY = ''
const FIRST = 'audio'
const MODES = [Mode.Default, Mode.Smart, Mode.Always, Mode.OnlyForced, Mode.None]
const LANGUAGES = [
  { value: 'de', label: 'Deutsch' },
  { value: 'en', label: 'English' },
]

interface Picking {
  id: string
  title: string
  options: { value: string; label: string }[]
  value: string
  pick: (value: string) => void
  /** The line it was opened from: the focus goes back to it. */
  from: Host | null
}

/** Settings: a line each, its value at the right; a choice opens its list beside the lines, which say what they do there. `entry`: where the focus comes in from the menu. */
export function Settings({ entry }: { entry: Attach }) {
  const t = useWords()
  const go = useGo()
  const client = useQueryClient()
  const session = useSession((s) => s.session)
  const config = useMe().data?.Configuration
  const prefs = usePrefs().data
  const [about, setAbout] = useState<{ title: string; text: string }>()
  const [picking, setPicking] = useState<Picking>()
  /** The setting that didn't save, by its title. */
  const [failed, setFailed] = useState<string>()
  const save = (title: string, work: Promise<unknown>) => {
    setFailed(undefined)
    work.catch(() => setFailed(title))
  }
  const close = () => {
    const line = picking?.from
    setPicking(undefined)
    // Once the lines take the focus again: they don't while a list is open beside them.
    setTimeout(() => sendFocus(line), 60)
  }

  const languages = [{ value: ANY, label: t.settings.asTheTitleHasIt }, ...LANGUAGE_CODES.map((value) => ({ value, label: languageDisplayName(t.locale, bcp47(value)) ?? value }))]
  const choice = (id: string, title: string, text: string, options: Picking['options'], value: string, pick: (value: string) => void, known = true) => (
    <ListRow
      attachTo={id === FIRST ? entry : undefined}
      label={title}
      value={known ? (options.find((o) => o.value === value)?.label ?? value) : ''}
      chevron
      disabled={!known}
      onFocus={() => setAbout({ title, text })}
      onPress={(from) => setPicking({ id, title, options, value, pick, from })}
    />
  )
  const toggle = (title: string, text: string, on: boolean, flip: (on: boolean) => void, known = true) => (
    <ListRow label={title} value={known ? (on ? t.settings.on : t.settings.off) : ''} on={on} disabled={!known} onFocus={() => setAbout({ title, text })} onPress={() => flip(!on)} />
  )
  const known = !!config
  const s = t.settings
  return (
    <View style={styles.page}>
      <TVFocusGuideView autoFocus focusable={!picking} style={{ width: 900 }}>
        <Txt variant="heading">{s.title}</Txt>
        <Txt variant="small" color={colors.muted} style={{ marginTop: 6 }}>
          {session?.userName} · {s.signedInOn(session?.serverUrl.replace(/^https?:\/\//, '') ?? '')}
        </Txt>
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.lines}>
          <Sheet title={s.playback}>
            {choice(FIRST, s.audioLanguage, s.audioLanguageHint, languages, config?.AudioLanguagePreference ?? ANY, (code) => save(s.audioLanguage, saveConfiguration(client, { AudioLanguagePreference: code, PlayDefaultAudioTrack: !code })), known)}
            {choice('subtitles', s.subtitles, s.subtitlesHint, MODES.map((value) => ({ value, label: s.subtitleModes[value] })), config?.SubtitleMode ?? Mode.Default, (mode) => save(s.subtitles, saveConfiguration(client, { SubtitleMode: mode as Mode })), known)}
            {choice('subtitleLanguage', s.subtitleLanguage, s.subtitleLanguageHint, languages, config?.SubtitleLanguagePreference ?? ANY, (code) => save(s.subtitleLanguage, saveConfiguration(client, { SubtitleLanguagePreference: code })), known)}
            <ListRow label={s.subtitleSize} value={s.subtitleSizeValue} onFocus={() => setAbout({ title: s.subtitleSize, text: s.subtitleSizeHint })} />
            {toggle(s.autoplay, s.autoplayHint, config?.EnableNextEpisodeAutoPlay ?? true, (on) => save(s.autoplay, saveConfiguration(client, { EnableNextEpisodeAutoPlay: on })), known)}
            {toggle(s.skipIntros, s.skipIntrosHint, prefs?.skipIntros ?? false, (on) => save(s.skipIntros, savePrefs(client, { skipIntros: on }, prefChanges.skipIntros(on))), !!prefs)}
          </Sheet>
          <Sheet title={s.language}>
            {choice('language', s.language, s.languageHint, LANGUAGES, t.locale, (value) => {
              if (!session || !isProfileLanguage(value)) return
              setProfileLanguage(session.userId, value)
              save(s.language, savePrefs(client, { language: value }, prefChanges.language(value)))
            })}
          </Sheet>
          <Sheet title={s.account}>
            <ListRow label={s.switchProfile} chevron onFocus={() => setAbout({ title: s.switchProfile, text: s.switchProfileHint })} onPress={() => go.navigate('Profiles')} />
            <ListRow label={s.signOut} onFocus={() => setAbout({ title: s.signOut, text: s.signOutHint })} onPress={() => void signOut()} />
          </Sheet>
          <Txt variant="small" color={colors.muted}>
            {s.version(Constants.expoConfig?.version ?? '')}
          </Txt>
        </ScrollView>
      </TVFocusGuideView>
      <View style={styles.beside}>
        {picking ? (
          <Choices key={picking.id} picking={picking} onDone={close} />
        ) : (
          about && (
            <Animated.View key={about.title} entering={FadeIn.duration(200)} style={{ gap: 20 }}>
              <Txt variant="heading">{about.title}</Txt>
              <Txt color={colors.soft}>{about.text}</Txt>
              {failed === about.title && <Txt color={colors.bad}>{s.saveFailed}</Txt>}
            </Animated.View>
          )
        )}
      </View>
    </View>
  )
}

/** One setting's choices; Back leaves it as it was. */
function Choices({ picking, onDone }: { picking: Picking; onDone: () => void }) {
  useBack(() => {
    onDone()
    return true
  })
  return (
    <Animated.View entering={FadeInRight.duration(280)} style={{ flex: 1, gap: 24 }}>
      <Txt variant="heading">{picking.title}</Txt>
      <TVFocusGuideView trapFocusLeft trapFocusRight trapFocusUp trapFocusDown style={{ flex: 1 }}>
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 60 }}>
          <Sheet>
            {picking.options.map((o) => (
              <ListRow
                key={o.value}
                label={o.label}
                chosen={o.value === picking.value}
                preferred={o.value === picking.value}
                onPress={() => {
                  if (o.value !== picking.value) picking.pick(o.value)
                  onDone()
                }}
              />
            ))}
          </Sheet>
        </ScrollView>
      </TVFocusGuideView>
    </Animated.View>
  )
}

const styles = StyleSheet.create({
  page: { flex: 1, flexDirection: 'row', gap: 90, paddingTop: 160, paddingHorizontal: GUTTER },
  lines: { paddingTop: 34, paddingBottom: 80, gap: 40 },
  beside: { flex: 1, paddingTop: 120 },
})
