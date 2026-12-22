import { findServer, signInWords } from '@zontv/core'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { useRef, useState, type ReactNode } from 'react'
import { StyleSheet, View, type TextInputInstance } from 'react-native'
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller'
import Animated, { FadeInRight } from 'react-native-reanimated'
import { Button, RoundButton } from '../components/Button'
import { Field } from '../components/Field'
import { Moon } from '../components/Moon'
import { Mark } from '../components/Solid'
import { Txt } from '../components/Txt'
import { createApi, DEFAULT_SERVER, signIn, SignInError, useSession } from '../lib/session'
import { useBackStep } from '../lib/useBackStep'
import { useLayout } from '../lib/useLayout'
import { useQuickConnect } from '../lib/useQuickConnect'
import { useWords } from '../lib/words'
import { colors, fonts } from '../theme'

/**
 * Signing in: the server's address, asked once, then a name and password, or a code to approve
 * where one is signed in already (Jellyfin's Quick Connect).
 */
export default function SignIn() {
  // `username`: whose sign-in is asked again (an admin's profile). `server=other`: to another one.
  const { username, server: other } = useLocalSearchParams<{ username?: string; server?: string }>()
  const router = useRouter()
  const layout = useLayout()
  const t = useWords()
  // Only the first sign-in offers another server: the settings do, once someone is in.
  const signedIn = useSession((s) => !!s.session)
  const known = useSession((s) => s.server?.remote) ?? (DEFAULT_SERVER || undefined)
  const [server, setServer] = useState(other ? undefined : known)
  const [code, setCode] = useState(false)
  // A step back at a time; from the first one to where it was opened from, if anywhere.
  const step = code ? () => setCode(false) : server && server !== known ? () => setServer(undefined) : undefined
  useBackStep(step)
  const back = step ?? (signedIn && router.canGoBack() ? () => router.back() : undefined)
  return (
    <View style={{ flex: 1 }}>
      <Moon />
      <KeyboardAwareScrollView
        bottomOffset={108}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[styles.page, layout.tablet && { justifyContent: 'center' }, { paddingTop: layout.insets.top + 68, paddingBottom: layout.insets.bottom + 32, paddingLeft: layout.left + 4, paddingRight: layout.right + 4 }]}
      >
        <View style={styles.form}>
          <View style={styles.brand}>
            <Mark size={34} />
            <Txt variant="heading" accessibilityRole="none">
              ZonTV
            </Txt>
          </View>
          {!server ? (
            <Server key="server" first={!known} onFound={setServer} />
          ) : code ? (
            <Code key="code" server={server} onPassword={() => setCode(false)} />
          ) : (
            <Password key="password" server={server} username={username} onCode={() => setCode(true)} onServer={signedIn ? undefined : () => setServer(undefined)} />
          )}
        </View>
      </KeyboardAwareScrollView>
      {back && (
        <View style={{ position: 'absolute', top: layout.insets.top + 8, left: layout.insets.left + 16 }}>
          <RoundButton icon="chevron-left" label={t.title.back} onPress={back} />
        </View>
      )}
    </View>
  )
}

/** One step: what it asks, and its fields. */
function Step({ title, lead, children }: { title: string; lead: string; children: ReactNode }) {
  return (
    <Animated.View entering={FadeInRight.duration(280)} style={{ gap: 20 }}>
      <View style={{ gap: 8 }}>
        <Txt variant="display">{title}</Txt>
        <Txt color={colors.soft}>{lead}</Txt>
      </View>
      {children}
    </Animated.View>
  )
}

/** `first`: nobody has signed in here yet, so it says what ZonTV is. */
function Server({ first, onFound }: { first: boolean; onFound: (server: string) => void }) {
  const t = useWords()
  const [address, setAddress] = useState('')
  const [error, setError] = useState<string>()
  const [busy, setBusy] = useState(false)
  const find = async () => {
    if (busy || !address.trim()) return
    setBusy(true)
    setError(undefined)
    const found = await findServer(address, createApi)
    setBusy(false)
    if (typeof found === 'object') onFound(found.url)
    else setError(found === 'insecure' ? t.signIn.insecure : t.signIn.noServer)
  }
  return (
    <Step title={t.signIn.serverTitle} lead={first ? `${t.signIn.welcome} ${t.signIn.serverHow}` : t.signIn.serverHow}>
      <Field label={t.signIn.server} value={address} onChangeText={setAddress} placeholder={t.signIn.serverExample} keyboardType="url" textContentType="URL" autoComplete="url" returnKeyType="go" onSubmitEditing={() => void find()} error={error} />
      <Button kind="primary" label={t.signIn.next} loading={busy} disabled={!address.trim()} onPress={() => void find()} />
    </Step>
  )
}

function Password({ server, username: asked, onCode, onServer }: { server: string; username?: string; onCode: () => void; onServer?: () => void }) {
  const t = useWords()
  const ended = useSession((s) => s.endedBy === 'server')
  const [username, setUsername] = useState(asked ?? '')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string>()
  const [busy, setBusy] = useState(false)
  // Set at once, unlike state: the keyboard's Go and a tap in the same frame would send a wrong
  // password twice, and both count toward the server's lockout.
  const running = useRef(false)
  const second = useRef<TextInputInstance>(null)
  const submit = async () => {
    if (running.current || !username.trim()) return
    running.current = true
    setBusy(true)
    setError(undefined)
    try {
      await signIn(server, username.trim(), password)
    } catch (problem) {
      const { reason, triesLeft } = problem instanceof SignInError ? problem : { reason: 'unreachable' as const, triesLeft: undefined }
      // Core's words for it, as on the web: a wrong password says how many tries are left.
      setError(signInWords(reason, t, { wrongPassword: t.signIn.wrongPassword, unreachable: t.signIn.unreachable, triesLeft }).message)
      setBusy(false)
    } finally {
      running.current = false
    }
  }
  return (
    <Step title={t.signIn.title} lead={asked ? t.profiles.admin : ended ? t.signIn.ended : t.signIn.subtitle(server.replace(/^https?:\/\//, ''))}>
      <Field label={t.signIn.username} value={username} onChangeText={setUsername} textContentType="username" autoComplete="username" returnKeyType="next" submitBehavior="submit" onSubmitEditing={() => second.current?.focus()} />
      <Field ref={second} password label={t.signIn.password} value={password} onChangeText={setPassword} textContentType="password" autoComplete="current-password" returnKeyType="go" onSubmitEditing={() => void submit()} error={error} />
      <Button kind="primary" label={t.signIn.submit} loading={busy} disabled={!username.trim()} onPress={() => void submit()} />
      <View style={{ gap: 2 }}>
        <Button kind="plain" label={t.signIn.withCode} onPress={onCode} />
        {onServer && <Button kind="plain" label={t.signIn.otherServer} onPress={onServer} />}
      </View>
    </Step>
  )
}

function Code({ server, onPassword }: { server: string; onPassword: () => void }) {
  const t = useWords()
  const { code, error, again } = useQuickConnect(server)
  return (
    <Step title={t.signIn.withCode} lead={t.signIn.codeLead}>
      {error ? (
        <View style={styles.panel}>
          <Txt variant="title">{error.message}</Txt>
          {error.again && <Button label={error.again} icon="refresh-ccw" onPress={again} />}
        </View>
      ) : (
        <View style={styles.panel}>
          <Txt accessibilityLabel={code?.split('').join(' ')} maxFontSizeMultiplier={1.15} adjustsFontSizeToFit numberOfLines={1} style={styles.code}>
            {code ? `${code.slice(0, 3)} ${code.slice(3)}` : '··· ···'}
          </Txt>
          <View style={{ gap: 10 }}>
            {t.signIn.codeSteps.map((step, i) => (
              <View key={step} style={{ flexDirection: 'row', gap: 10 }}>
                <Txt color={colors.muted} style={{ minWidth: 14, textAlign: 'center' }}>
                  {i + 1}
                </Txt>
                <Txt color={colors.soft} style={{ flex: 1 }}>
                  {step}
                </Txt>
              </View>
            ))}
          </View>
          <Txt variant="small" color={colors.muted} style={{ textAlign: 'center' }}>
            {t.signIn.waiting}
          </Txt>
        </View>
      )}
      <Button kind="plain" label={t.signIn.withPassword} onPress={onPassword} />
    </Step>
  )
}

const styles = StyleSheet.create({
  // From the top on a phone, so the keyboard comes up under the fields and nothing jumps.
  page: { flexGrow: 1 },
  form: { width: '100%', maxWidth: 420, alignSelf: 'center', gap: 34 },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  panel: { gap: 22, padding: 24, borderRadius: 28, borderCurve: 'continuous', backgroundColor: colors.sheet },
  code: { fontFamily: fonts.heading, fontSize: 58, lineHeight: 66, letterSpacing: 5, textAlign: 'center', fontVariant: ['tabular-nums'] },
})
