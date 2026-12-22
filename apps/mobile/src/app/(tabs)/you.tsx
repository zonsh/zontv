import { SubtitlePlaybackMode as Mode } from '@jellyfin/sdk/lib/generated-client/models'
import { useQueryClient } from '@tanstack/react-query'
import { Dialog, haptic, Sheet, toast } from '@zonsh/ui-native'
import { bcp47, isProfileLanguage, LANGUAGE_CODES, languageDisplayName, prefChanges } from '@zontv/core'
import Constants from 'expo-constants'
import { useRouter, useScrollToTop } from 'expo-router'
import { useRef, useState } from 'react'
import { ScrollView, View, type ScrollViewInstance } from 'react-native'
import { Button } from '../../components/Button'
import { Face } from '../../components/Face'
import { Line, Lines } from '../../components/Lines'
import { Txt } from '../../components/Txt'
import { saveConfiguration, savePrefs, useMe, useProfilePrefs } from '../../lib/library'
import { setProfileLanguage, signOut, useSession } from '../../lib/session'
import { useLayout } from '../../lib/useLayout'
import { useWords } from '../../lib/words'
import { colors } from '../../theme'

/** No preferred language: the title's own default track. */
const ANY = ''
const MODES = [Mode.Default, Mode.Smart, Mode.Always, Mode.OnlyForced, Mode.None]
const LANGUAGES = [
  { value: 'de', label: 'Deutsch' },
  { value: 'en', label: 'English' },
]

interface Choice {
  title: string
  hint?: string
  options: { value: string; label: string }[]
  value: string
  pick: (value: string) => void
}

/** The profile: who is watching, how things play for them, and the way to another profile or out. */
export default function You() {
  const t = useWords()
  const s = t.settings
  const router = useRouter()
  const layout = useLayout()
  const client = useQueryClient()
  const session = useSession((state) => state.session)
  const config = useMe().data?.Configuration
  const prefs = useProfilePrefs().data
  const scroller = useRef<ScrollViewInstance>(null)
  useScrollToTop(scroller)
  const [choice, setChoice] = useState<Choice>()
  const [choosing, setChoosing] = useState(false)
  // Asked first: getting back in takes the password, whose wrong tries count toward the server's lockout.
  const [leaving, setLeaving] = useState(false)
  const save = (work: Promise<unknown>) => void work.catch(() => toast({ title: s.saveFailed, tone: 'destructive' }))

  const languages = [{ value: ANY, label: s.asTheTitleHasIt }, ...LANGUAGE_CODES.map((value) => ({ value, label: languageDisplayName(t.locale, bcp47(value)) ?? value }))]
  const known = !!config
  const line = (next: Choice, ready = known) => (
    <Line
      label={next.title}
      value={ready ? (next.options.find((o) => o.value === next.value)?.label ?? next.value) : undefined}
      chevron
      disabled={!ready}
      onPress={() => {
        setChoice(next)
        setChoosing(true)
      }}
    />
  )
  const toggle = (label: string, hint: string, on: boolean, flip: (on: boolean) => void, ready: boolean) => (
    <Line
      label={label}
      hint={hint}
      on={on}
      disabled={!ready}
      onPress={() => {
        haptic.selection()
        flip(!on)
      }}
    />
  )
  const server = session?.serverUrl.replace(/^https?:\/\//, '') ?? ''
  return (
    <View style={{ flex: 1 }}>
      <ScrollView ref={scroller} showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingTop: layout.top + 14, paddingBottom: layout.bottom, paddingLeft: layout.left, paddingRight: layout.right }}>
        <View style={{ width: '100%', maxWidth: 620, alignSelf: 'center', gap: 32 }}>
          <View style={{ alignItems: 'center', gap: 14 }}>
            <Face size={96} />
            <Txt variant="display" style={{ textAlign: 'center' }}>
              {session?.userName}
            </Txt>
            <Button small icon="users" label={s.switchProfile} onPress={() => router.push('/profiles')} />
          </View>
          <Lines title={s.playback}>
            {line({ title: s.audioLanguage, hint: s.audioLanguageHint, options: languages, value: config?.AudioLanguagePreference ?? ANY, pick: (code) => save(saveConfiguration(client, { AudioLanguagePreference: code, PlayDefaultAudioTrack: !code })) })}
            {line({
              title: s.subtitles,
              hint: s.subtitlesHint,
              options: MODES.map((value) => ({ value, label: s.subtitleModes[value] })),
              value: config?.SubtitleMode ?? Mode.Default,
              pick: (mode) => save(saveConfiguration(client, { SubtitleMode: mode as Mode })),
            })}
            {line({ title: s.subtitleLanguage, hint: s.subtitleLanguageHint, options: languages, value: config?.SubtitleLanguagePreference ?? ANY, pick: (code) => save(saveConfiguration(client, { SubtitleLanguagePreference: code })) })}
            {toggle(s.autoplay, s.autoplayHint, config?.EnableNextEpisodeAutoPlay ?? true, (on) => save(saveConfiguration(client, { EnableNextEpisodeAutoPlay: on })), known)}
            {toggle(s.skipIntros, s.skipIntrosHint, prefs?.skipIntros ?? false, (on) => save(savePrefs(client, { skipIntros: on }, prefChanges.skipIntros(on))), !!prefs)}
          </Lines>
          <Lines hint={s.languageHint}>
            {line(
              {
                title: s.language,
                options: LANGUAGES,
                value: t.locale,
                pick: (value) => {
                  if (!session || !isProfileLanguage(value)) return
                  setProfileLanguage(session.userId, value)
                  save(savePrefs(client, { language: value }, prefChanges.language(value)))
                },
              },
              !!session,
            )}
          </Lines>
          <Lines title={s.account}>
            <Line label={s.server} value={server} hint={s.serverHint} onPress={() => router.push({ pathname: '/sign-in', params: { server: 'other' } })} chevron />
            <Line label={s.signOut} bad onPress={() => setLeaving(true)} />
          </Lines>
          <Txt variant="small" color={colors.muted} style={{ textAlign: 'center' }}>
            {s.version(Constants.expoConfig?.version ?? '')}
          </Txt>
        </View>
      </ScrollView>
      <Sheet open={choosing} onOpenChange={setChoosing} title={choice?.title} description={choice?.hint}>
        <View accessibilityRole="radiogroup" style={{ paddingBottom: 8 }}>
          {choice?.options.map((o) => (
            <Line
              key={o.value}
              label={o.label}
              chosen={o.value === choice.value}
              onPress={() => {
                if (o.value !== choice.value) {
                  haptic.selection()
                  choice.pick(o.value)
                }
                setChoosing(false)
              }}
            />
          ))}
        </View>
      </Sheet>
      <Dialog open={leaving} onOpenChange={setLeaving} title={t.home.signOutConfirm} message={s.signOutHint} confirmLabel={s.signOut} cancelLabel={t.home.staySignedIn} tone="destructive" onConfirm={() => void signOut()} />
    </View>
  )
}
