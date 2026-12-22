import { fetchProfilePrefs, pinHash, userImageUrl, type Profile } from '@zontv/core'
import { getUserApi } from '@jellyfin/sdk/lib/utils/api/user-api'
import { Image } from 'expo-image'
import { useState, type ReactNode } from 'react'
import { ActivityIndicator, Pressable, StyleSheet, TVFocusGuideView, View } from 'react-native'
import Animated, { FadeIn, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated'
import { Button } from '../components/Button'
import { Icon } from '../components/Icon'
import { Screen } from '../components/Screen'
import { Txt } from '../components/Txt'
import { useRememberFocus } from '../lib/focus'
import { useBack, useGo } from '../lib/navigation'
import { usePicked } from '../lib/picked'
import { createApi, switchTo, useSession } from '../lib/session'
import { useWords } from '../lib/words'
import { colors, QUICK } from '../theme'

/**
 * "Who's watching?": the profiles signed in here. One with a PIN asks for it, and an admin's for
 * its sign-in, as the web does: a TV is everyone's in the house.
 */
export function Profiles() {
  const go = useGo()
  const t = useWords()
  const { profiles, current, server } = useSession()
  const [busy, setBusy] = useState<string>()
  const [error, setError] = useState<string>()
  const [locked, setLocked] = useState<{ profile: Profile; pin: string }>()
  const back = go.canGoBack()
  useBack(
    () => {
      if (!locked) return false
      setLocked(undefined)
      return true
    },
    { leaves: !back && !locked },
  )

  const open = (profile: Profile) => {
    switchTo(profile.userId)
    usePicked.setState({ picked: true, ask: false })
    go.reset('Main')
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
      if (me.Policy?.IsAdministrator) go.navigate('SignIn', { username: profile.userName })
      else if (prefs.pin) setLocked({ profile, pin: prefs.pin })
      else open(profile)
    } catch {
      // Not opened unasked: whether it has a PIN isn't known.
      setError(t.profiles.notOpened)
    } finally {
      setBusy(undefined)
    }
  }

  if (locked)
    return (
      <Screen key="pin">
        <Pin name={locked.profile.userName} right={(pin) => pinHash(locked.profile.userId, pin) === locked.pin} onRight={() => open(locked.profile)} />
      </Screen>
    )
  return (
    <Screen key="people">
      <View style={styles.middle}>
        <Txt variant="display">{t.profiles.title}</Txt>
        <TVFocusGuideView autoFocus style={styles.people}>
          {profiles.map((profile) => (
            <Person key={profile.userId} name={profile.userName} preferred={profile.userId === current} busy={busy === profile.userId} onPress={() => void choose(profile)}>
              <Face server={server?.remote} profile={profile} />
            </Person>
          ))}
          <Person name={t.profiles.add} onPress={() => go.navigate('SignIn')}>
            <Icon name="plus" size={64} color={colors.soft} />
          </Person>
        </TVFocusGuideView>
        <Txt color={colors.bad} accessibilityLiveRegion="polite" style={{ height: 40 }}>
          {error}
        </Txt>
      </View>
    </Screen>
  )
}

/** A profile's picture over its first letter, which shows where there's none. */
function Face({ server, profile }: { server?: string; profile: Profile }) {
  const uri = server && userImageUrl(createApi(server), { Id: profile.userId }, { maxWidth: 480 })
  return (
    <>
      <Txt variant="display">{profile.userName.slice(0, 1).toUpperCase()}</Txt>
      {!!uri && <Image source={uri} contentFit="cover" style={StyleSheet.absoluteFill} />}
    </>
  )
}

/** A round face; the focus rings it in white and lights its name. Neither is scaled: the letter would hop. */
function Person({ name, preferred, busy, onPress, children }: { name: string; preferred?: boolean; busy?: boolean; onPress: () => void; children: ReactNode }) {
  const lit = useSharedValue(0)
  const { attach, remember, preferred: wanted } = useRememberFocus({ preferred })
  const ring = useAnimatedStyle(() => ({ opacity: lit.get(), transform: [{ scale: 0.94 + lit.get() * 0.06 }] }))
  const bright = useAnimatedStyle(() => ({ opacity: 0.6 + lit.get() * 0.4 }))
  return (
    <Pressable
      ref={attach}
      accessibilityRole="button"
      accessibilityLabel={name}
      hasTVPreferredFocus={wanted}
      tvParallaxProperties={{ enabled: false }}
      onFocus={() => {
        lit.set(withTiming(1, QUICK))
        remember()
      }}
      onBlur={() => lit.set(withTiming(0, QUICK))}
      onPress={onPress}
      style={styles.person}
    >
      <Animated.View style={[styles.ring, ring]} />
      <View style={styles.face}>{busy ? <ActivityIndicator size="large" color={colors.foreground} /> : children}</View>
      <Animated.View style={bright}>
        <Txt variant="title" numberOfLines={1}>
          {name}
        </Txt>
      </Animated.View>
    </Pressable>
  )
}

const DIGITS = [['1', '2', '3'], ['4', '5', '6'], ['7', '8', '9'], ['0']]

function Pin({ name, right, onRight }: { name: string; right: (pin: string) => boolean; onRight: () => void }) {
  const t = useWords()
  const [pin, setPin] = useState('')
  const [wrong, setWrong] = useState(false)
  const add = (digit: string) => {
    const next = pin + digit
    setWrong(false)
    if (next.length < 4) return setPin(next)
    setPin('')
    if (right(next)) onRight()
    else setWrong(true)
  }
  return (
    <Animated.View entering={FadeIn.duration(260)} style={styles.middle}>
      <Txt variant="display">{t.profiles.pin(name)}</Txt>
      <View style={styles.dots}>
        {[0, 1, 2, 3].map((i) => (
          <View key={i} style={[styles.dot, i < pin.length && { backgroundColor: colors.foreground }]} />
        ))}
      </View>
      <Txt color={colors.bad} accessibilityLiveRegion="polite" style={{ height: 40 }}>
        {wrong ? t.profiles.wrongPin : ''}
      </Txt>
      <View style={{ gap: 14, alignItems: 'center' }}>
        {DIGITS.map((line) => (
          <View key={line.join('')} style={{ flexDirection: 'row', gap: 14 }}>
            {line.map((digit) => (
              <Button key={digit} label={digit} onPress={() => add(digit)} preferred={digit === '5'} />
            ))}
          </View>
        ))}
        <Button quiet label={t.profiles.erase} onPress={() => setPin(pin.slice(0, -1))} />
      </View>
    </Animated.View>
  )
}

const FACE = 220
const styles = StyleSheet.create({
  middle: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 40 },
  people: { flexDirection: 'row', gap: 60, paddingVertical: 30 },
  person: { width: FACE + 40, alignItems: 'center', gap: 28 },
  face: { width: FACE, height: FACE, borderRadius: FACE / 2, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', backgroundColor: colors.card },
  ring: { position: 'absolute', top: -11, left: 9, width: FACE + 22, height: FACE + 22, borderRadius: FACE / 2 + 11, borderWidth: 5, borderColor: colors.foreground },
  dots: { flexDirection: 'row', gap: 26 },
  dot: { width: 26, height: 26, borderRadius: 13, backgroundColor: colors.glass },
})
