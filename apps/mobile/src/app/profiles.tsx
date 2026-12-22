import { getUserApi } from '@jellyfin/sdk/lib/utils/api/user-api'
import { haptic, Icon, Spinner } from '@zonsh/ui-native'
import { fetchProfilePrefs, pinHash, type Profile } from '@zontv/core'
import { useRouter } from 'expo-router'
import { useState, type ReactNode } from 'react'
import { Pressable, ScrollView, StyleSheet, View } from 'react-native'
import Animated, { FadeIn, useAnimatedStyle, useReducedMotion, useSharedValue, withSequence, withTiming } from 'react-native-reanimated'
import { RoundButton } from '../components/Button'
import { Face } from '../components/Face'
import { Moon } from '../components/Moon'
import { Txt } from '../components/Txt'
import { usePicked } from '../lib/picked'
import { createApi, switchTo, useSession } from '../lib/session'
import { useAnnounce } from '../lib/useAnnounce'
import { useBackStep } from '../lib/useBackStep'
import { useLayout } from '../lib/useLayout'
import { useWords } from '../lib/words'
import { colors, fonts } from '../theme'

/**
 * "Who's watching?": the profiles signed in here. One with a PIN asks for it, and an admin's for
 * its sign-in, as the web and the TV do: a family's tablet is everyone's.
 */
export default function Profiles() {
  const router = useRouter()
  const t = useWords()
  const layout = useLayout()
  const { profiles, current, server } = useSession()
  const [busy, setBusy] = useState<string>()
  const [error, setError] = useState<string>()
  const [locked, setLocked] = useState<{ profile: Profile; pin: string }>()
  const asked = usePicked((s) => s.ask)
  const back = router.canGoBack() && !asked
  useAnnounce(error)
  useBackStep(locked && (() => setLocked(undefined)))

  const open = (profile: Profile) => {
    haptic.selection()
    switchTo(profile.userId)
    usePicked.setState({ picked: true, ask: false })
    router.dismissTo('/')
  }
  const choose = async (profile: Profile) => {
    if (busy || !server) return
    // Whoever is watching now has shown who they are.
    if (back && profile.userId === current) return open(profile)
    setBusy(profile.userId)
    setError(undefined)
    try {
      const api = createApi(server.remote, profile.accessToken)
      const [prefs, { data: me }] = await Promise.all([fetchProfilePrefs({ api, userId: profile.userId }), getUserApi(api).getCurrentUser()])
      if (me.Policy?.IsAdministrator) router.push({ pathname: '/sign-in', params: { username: profile.userName } })
      else if (prefs.pin) setLocked({ profile, pin: prefs.pin })
      else open(profile)
    } catch {
      // Not opened unasked: whether it has a PIN isn't known.
      setError(t.profiles.notOpened)
    } finally {
      setBusy(undefined)
    }
  }
  const face = layout.tablet ? 132 : Math.min(112, (layout.room - 40) / 2 - 8)
  return (
    <View style={{ flex: 1 }}>
      <Moon />
      {locked ? (
        <Pin key={locked.profile.userId} profile={locked.profile} right={(pin) => pinHash(locked.profile.userId, pin) === locked.pin} onRight={() => open(locked.profile)} />
      ) : (
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={[styles.page, { paddingTop: layout.insets.top + 64, paddingBottom: layout.insets.bottom + 40, paddingLeft: layout.left, paddingRight: layout.right }]}>
          <Animated.View entering={FadeIn.duration(300)} style={{ alignItems: 'center', gap: 40 }}>
            <Txt variant="display" style={{ textAlign: 'center' }}>
              {t.profiles.title}
            </Txt>
            <View style={[styles.people, { maxWidth: layout.tablet ? 720 : 2 * face + 60 }]}>
              {profiles.map((profile) => (
                <Person key={profile.userId} name={profile.userName} size={face} onPress={() => void choose(profile)}>
                  {busy === profile.userId ? <Spinner size="lg" label={t.player.loading} /> : <Face profile={profile} size={face} />}
                </Person>
              ))}
              <Person name={t.profiles.add} size={face} onPress={() => router.push('/sign-in')}>
                <Icon name="plus" size={32} color={colors.soft} />
              </Person>
            </View>
            {!!error && (
              <Txt color={colors.bad} style={{ textAlign: 'center', maxWidth: 420 }}>
                {error}
              </Txt>
            )}
          </Animated.View>
        </ScrollView>
      )}
      {(locked || back) && (
        <View style={{ position: 'absolute', top: layout.insets.top + 8, left: layout.insets.left + 16 }}>
          <RoundButton icon="chevron-left" label={t.title.back} onPress={() => (locked ? setLocked(undefined) : router.back())} />
        </View>
      )}
    </View>
  )
}

function Person({ name, size, onPress, children }: { name: string; size: number; onPress: () => void; children: ReactNode }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={name} onPress={onPress} style={({ pressed }) => [{ width: size + 16, alignItems: 'center', gap: 12 }, pressed && { opacity: 0.6 }]}>
      <View style={[styles.face, { width: size, height: size, borderRadius: size / 2 }]}>{children}</View>
      <Txt variant="title" numberOfLines={2} style={{ textAlign: 'center' }}>
        {name}
      </Txt>
    </Pressable>
  )
}

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'erase'] as const
const KEY = 74
const LENGTH = 4

function Pin({ profile, right, onRight }: { profile: Profile; right: (pin: string) => boolean; onRight: () => void }) {
  const t = useWords()
  const layout = useLayout()
  const still = useReducedMotion()
  const [pin, setPin] = useState('')
  const [wrong, setWrong] = useState(false)
  useAnnounce(wrong ? t.profiles.wrongPin : undefined)
  const shake = useSharedValue(0)
  const shaken = useAnimatedStyle(() => ({ transform: [{ translateX: shake.get() }] }))
  const add = (digit: string) => {
    const next = pin + digit
    setWrong(false)
    if (next.length < LENGTH) return setPin(next)
    if (right(next)) return onRight()
    setPin('')
    setWrong(true)
    haptic.notify('error')
    if (!still) shake.set(withSequence(...[12, -10, 7, -4, 0].map((x) => withTiming(x, { duration: 60 }))))
  }
  const key = layout.short ? 52 : KEY
  return (
    <ScrollView contentContainerStyle={[styles.page, { paddingTop: layout.insets.top + 50, paddingBottom: layout.insets.bottom + 24 }]}>
      <Animated.View entering={FadeIn.duration(260)} style={{ alignItems: 'center', gap: layout.short ? 10 : 22 }}>
        {!layout.short && <Face profile={profile} size={84} />}
        <Txt variant="heading" style={{ textAlign: 'center' }}>
          {t.profiles.pin(profile.userName)}
        </Txt>
        <Animated.View accessible accessibilityLabel={`${pin.length} / ${LENGTH}`} style={[{ flexDirection: 'row', gap: 20, paddingVertical: 6 }, shaken]}>
          {Array.from({ length: LENGTH }, (_, i) => (
            <View key={i} style={[styles.dot, i < pin.length && { backgroundColor: colors.foreground }]} />
          ))}
        </Animated.View>
        <Txt variant="small" color={colors.bad} style={{ minHeight: 20 }}>
          {wrong ? t.profiles.wrongPin : ''}
        </Txt>
        <View style={{ width: 3 * key + 2 * 20, flexDirection: 'row', flexWrap: 'wrap', columnGap: 20, rowGap: layout.short ? 6 : 14 }}>
          {KEYS.map((k) =>
            k === '' ? (
              <View key="none" style={{ width: key, height: key }} />
            ) : (
              <Pressable
                key={k}
                accessibilityRole="keyboardkey"
                accessibilityLabel={k === 'erase' ? t.profiles.erase : k}
                onPress={() => (k === 'erase' ? setPin(pin.slice(0, -1)) : add(k))}
                style={({ pressed }) => [styles.key, { width: key, height: key, borderRadius: key / 2 }, k !== 'erase' && { backgroundColor: pressed ? colors.glassPressed : colors.glass }, k === 'erase' && pressed && { opacity: 0.5 }]}
              >
                {k === 'erase' ? (
                  <Icon name="arrow-left" size={24} color={colors.soft} />
                ) : (
                  <Txt allowFontScaling={false} style={styles.digit}>
                    {k}
                  </Txt>
                )}
              </Pressable>
            ),
          )}
        </View>
      </Animated.View>
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  page: { flexGrow: 1, justifyContent: 'center' },
  people: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', columnGap: 28, rowGap: 30 },
  face: { overflow: 'hidden', alignItems: 'center', justifyContent: 'center', backgroundColor: colors.glass },
  dot: { width: 14, height: 14, borderRadius: 7, backgroundColor: colors.glassPressed },
  key: { alignItems: 'center', justifyContent: 'center' },
  digit: { fontFamily: fonts.regular, fontSize: 28, lineHeight: 36 },
})
