import { findServer, signInWords } from '@zontv/core'
import { useRef, useState, type ReactNode } from 'react'
import { ActivityIndicator, StyleSheet, TVFocusGuideView, View } from 'react-native'
import Animated, { FadeIn } from 'react-native-reanimated'
import { Button } from '../components/Button'
import { Field, type FieldHandle } from '../components/Field'
import { Mark } from '../components/Icon'
import { Screen } from '../components/Screen'
import { Txt } from '../components/Txt'
import { useBack, useGo, type ScreenProps } from '../lib/navigation'
import { createApi, signIn, SignInError, useSession } from '../lib/session'
import { useQuickConnect } from '../lib/useQuickConnect'
import { useWords } from '../lib/words'
import { colors, EDGE, GUTTER } from '../theme'

/**
 * Signing in: the server's address first, once, then a code to approve on a phone (Jellyfin's
 * Quick Connect), as typing on a TV is poor; a name and password are the other way.
 */
export function SignIn({ params }: ScreenProps<'SignIn'>) {
  const go = useGo()
  const known = useSession((s) => s.server?.remote)
  const [server, setServer] = useState(known)
  const [typing, setTyping] = useState(!!params?.username)
  const back = go.canGoBack()
  // A step back at a time; from the first one out, as any first screen.
  useBack(
    () => {
      if (typing) setTyping(false)
      else if (server && !known) setServer(undefined)
      else return false
      return true
    },
    { leaves: !back && !typing && !(server && !known) },
  )
  return (
    <Screen>
      <View style={styles.mark}>
        <Mark size={52} />
        <Txt variant="heading">ZonTV</Txt>
      </View>
      {!server ? <Server onFound={setServer} /> : typing ? <Password server={server} username={params?.username} onCode={() => setTyping(false)} /> : <Code server={server} onPassword={() => setTyping(true)} onServer={() => setServer(undefined)} />}
    </Screen>
  )
}

function Step({ title, lead, children }: { title: string; lead: string; children: ReactNode }) {
  return (
    <Animated.View entering={FadeIn.duration(360)} style={styles.step}>
      <Txt variant="display">{title}</Txt>
      <Txt color={colors.soft} style={{ marginBottom: 26 }}>
        {lead}
      </Txt>
      {children}
    </Animated.View>
  )
}

function Server({ onFound }: { onFound: (server: string) => void }) {
  const t = useWords()
  const [address, setAddress] = useState(useSession.getState().server?.remote ?? '')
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
    <Step title={t.signIn.serverTitle} lead={t.signIn.serverLead}>
      <Field label={t.signIn.server} value={address} onChangeText={setAddress} placeholder={t.signIn.serverExample} keyboardType="url" returnKeyType="done" onSubmitEditing={() => void find()} error={error} preferred />
      <View style={styles.buttons}>
        <Button label={t.signIn.next} loading={busy} disabled={!address.trim()} onPress={() => void find()} />
      </View>
    </Step>
  )
}

function Code({ server, onPassword, onServer }: { server: string; onPassword: () => void; onServer: () => void }) {
  const t = useWords()
  const ended = useSession((s) => s.endedBy === 'server')
  const { code, error, again } = useQuickConnect(server)
  return (
    <Step title={t.signIn.title} lead={ended ? t.signIn.ended : t.signIn.codeLead}>
      <View style={styles.panel}>
        {error ? (
          <>
            <Txt variant="title">{error.message}</Txt>
            {error.again && (
              <View style={styles.buttons}>
                <Button label={error.again} icon="refresh-ccw" onPress={again} preferred />
              </View>
            )}
          </>
        ) : (
          <>
            <Txt variant="display" style={styles.code} accessibilityLabel={code?.split('').join(' ')}>
              {code ? `${code.slice(0, 3)} ${code.slice(3)}` : '··· ···'}
            </Txt>
            <View style={{ gap: 10 }}>
              {t.signIn.codeSteps.map((step, i) => (
                <Txt key={step} color={colors.soft}>
                  {i + 1}.  {step}
                </Txt>
              ))}
            </View>
            <View style={styles.waiting}>
              <ActivityIndicator color={colors.muted} />
              <Txt variant="small" color={colors.muted}>
                {t.signIn.waiting}
              </Txt>
            </View>
          </>
        )}
      </View>
      <TVFocusGuideView autoFocus style={styles.buttons}>
        <Button label={t.signIn.withPassword} onPress={onPassword} preferred={!error} />
        <Button quiet label={t.signIn.otherServer} onPress={onServer} />
      </TVFocusGuideView>
    </Step>
  )
}

function Password({ server, username: asked, onCode }: { server: string; username?: string; onCode: () => void }) {
  const t = useWords()
  const [username, setUsername] = useState(asked ?? '')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string>()
  const [busy, setBusy] = useState(false)
  // Set at once, unlike state: two presses in a frame would count twice toward the lockout.
  const running = useRef(false)
  const second = useRef<FieldHandle>(null)
  const submit = async () => {
    if (running.current || !username) return
    running.current = true
    setBusy(true)
    setError(undefined)
    try {
      await signIn(server, username, password)
    } catch (problem) {
      const { reason, triesLeft } = problem instanceof SignInError ? problem : { reason: 'unreachable' as const, triesLeft: undefined }
      setError(signInWords(reason, t, { wrongPassword: t.signIn.wrongPassword, unreachable: t.signIn.unreachable, triesLeft }).message)
      setBusy(false)
    } finally {
      running.current = false
    }
  }
  return (
    <Step title={t.signIn.title} lead={asked ? t.profiles.admin : server.replace(/^https?:\/\//, '')}>
      <Field label={t.signIn.username} value={username} onChangeText={setUsername} textContentType="username" returnKeyType="next" onSubmitEditing={() => second.current?.edit()} preferred={!asked} />
      <Field ref={second} label={t.signIn.password} value={password} onChangeText={setPassword} secureTextEntry textContentType="password" returnKeyType="done" onSubmitEditing={() => void submit()} error={error} preferred={!!asked} />
      <View style={styles.buttons}>
        <Button label={t.signIn.submit} loading={busy} disabled={!username} onPress={() => void submit()} />
        <Button quiet label={t.signIn.withCode} onPress={onCode} />
      </View>
    </Step>
  )
}

const styles = StyleSheet.create({
  mark: { position: 'absolute', top: EDGE, left: GUTTER, flexDirection: 'row', alignItems: 'center', gap: 18 },
  step: { flex: 1, alignSelf: 'center', justifyContent: 'center', width: 980, gap: 26 },
  panel: { gap: 30, padding: 48, borderRadius: 32, backgroundColor: colors.sheet, borderWidth: 1, borderColor: colors.line },
  code: { fontSize: 104, lineHeight: 116, letterSpacing: 10, fontVariant: ['tabular-nums'] },
  waiting: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  buttons: { flexDirection: 'row', gap: 20, marginTop: 14 },
})
