import AsyncStorage from '@amazon-devices/react-native-async-storage__async-storage'
import { useTVEventHandler } from '@amazon-devices/react-native-kepler'
import { WebView } from '@amazon-devices/webview'
import { type ComponentRef, useCallback, useEffect, useRef, useState } from 'react'
import { AppState, BackHandler, StyleSheet, View } from 'react-native'
import { AddressScreen } from './AddressScreen.tsx'
import { holds, type Origin, originLabel, originOf, originText, startAddress } from './address.ts'
import { backScript, bridgeScript, hear, hiddenScript, mayLoad, newKey } from './bridge.ts'
import { GROUND, styles as look } from './look.ts'
import { Over, Pill } from './parts.tsx'
import { t } from './words.ts'

const SERVER_KEY = 'zontv.server'
const RETRY_MS = 8_000
/** How long the page may take to say whether it took Back: one that hangs says nothing at all. */
const SILENT_MS = 2_000

type Problem = { kind: 'unreachable' } | { kind: 'status'; code: number } | { kind: 'certificate' } | { kind: 'moved'; to: string }
type Shown = { screen: 'address' } | { screen: 'menu' } | ({ screen: 'problem' } & Problem)

/**
 * The whole app: ZonTV's page from the viewer's own server, and over it, one at a time, the screen
 * that asks for the server's address or a notice. It does what apps/androidtv does, as far as Vega lets it.
 *
 * The remote: the web view gives the page the arrows, OK and the media keys itself. Back is taken here
 * and sent on (bridge.ts), not left to the web view (`allowSystemKeyEvents`): that keeps every Back it
 * gets, so a page that hangs or failed to load could never be left. Menu opens the app's own menu.
 */
export function App() {
  // undefined: not read yet.
  const [server, setServer] = useState<Origin | null>()
  const [over, setOver] = useState<Shown>()
  /** A new web view for each: another address, a reload, another try. */
  const [visit, setVisit] = useState<{ id: string; at?: string }>(() => ({ id: newKey() }))
  const web = useRef<ComponentRef<typeof WebView>>(null)
  const shown = useRef(false)
  const lastAt = useRef<string | undefined>(undefined)
  const silent = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  const open = useCallback((at?: string) => {
    shown.current = false
    clearTimeout(silent.current)
    setVisit({ id: newKey(), at })
  }, [])

  useEffect(() => {
    AsyncStorage.getItem(SERVER_KEY).then(
      (kept) => setServer((kept && originOf(kept)) || null),
      () => setServer(null),
    )
  }, [])

  const fail = (problem: Problem) => {
    shown.current = false
    // The address is being changed, or the menu is open: not taken away from under the viewer.
    setOver((now) => (now && now.screen !== 'problem' ? now : { screen: 'problem', ...problem }))
  }

  // No answer, or an error: asked again until it is there.
  const again = over?.screen === 'problem' && (over.kind === 'unreachable' || over.kind === 'status')
  useEffect(() => {
    if (!again) return
    const timer = setTimeout(() => open(lastAt.current), RETRY_MS)
    return () => clearTimeout(timer)
  }, [again, visit, open])

  const close = useCallback(() => {
    setOver(undefined)
    if (!shown.current) open(lastAt.current)
  }, [open])

  // Back
  useEffect(() => {
    const press = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!server || over?.screen === 'problem') BackHandler.exitApp()
      else if (over) close()
      else {
        clearTimeout(silent.current)
        silent.current = setTimeout(() => setOver((now) => now ?? { screen: 'menu' }), SILENT_MS)
        web.current?.injectJavaScript(backScript(server, visit.id))
      }
      return true
    })
    return () => press.remove()
  }, [server, over, visit, close])
  useTVEventHandler((event) => {
    if (event.eventType === 'menu' && server) setOver((now) => now ?? { screen: 'menu' })
  })

  // In the background nothing plays on. On return the film stands where it was, paused: Vega has taken its
  // decoder meanwhile, and asks for this after its screensaver too.
  useEffect(() => {
    const change = AppState.addEventListener('change', (state) => {
      if (state !== 'active' && server) web.current?.injectJavaScript(hiddenScript(server, visit.id))
    })
    return () => change.remove()
  }, [server, visit])

  if (server === undefined) return <View style={styles.page} />

  const problem = over?.screen === 'problem' ? over : undefined
  return (
    <View style={styles.page}>
      {server && (
        <WebView
          key={visit.id}
          ref={web}
          style={styles.page}
          source={{ uri: startAddress(server, visit.at) }}
          hasTVPreferredFocus={!over}
          javaScriptEnabled
          // The sign-in and the settings on this device.
          domStorageEnabled
          // Films, episodes and previews start by themselves, with sound.
          mediaPlaybackRequiresUserAction={false}
          // "Alexa, pause" reaches what plays (with the manifest's media part).
          allowsDefaultMediaControl
          // The page tells the server where a film was stopped as the app goes to the background.
          allowJavaScriptInBackground
          mixedContentMode="never"
          injectedJavaScriptBeforeContentLoaded={bridgeScript(server, visit.id)}
          onShouldStartLoadWithRequest={({ url }: { url: string }) => {
            const own = holds(server, url)
            // The server itself sends on elsewhere (it moved, or to https): said, not followed.
            if (!own && !shown.current && originOf(url) && !mayLoad(false, url)) fail({ kind: 'moved', to: originText(originOf(url)!) })
            return mayLoad(own, url)
          }}
          onLoad={({ nativeEvent: { url } }: { nativeEvent: { url: string } }) => {
            // Somewhere else after all: back to ZonTV.
            if (!holds(server, url)) return originOf(url) ? open(lastAt.current) : undefined
            shown.current = true
            lastAt.current = url
            setOver((now) => (now?.screen === 'problem' ? undefined : now))
          }}
          onMessage={({ nativeEvent: { data } }: { nativeEvent: { data: string } }) => {
            const said = hear(data, visit.id)
            if (!said) return
            if ('at' in said) lastAt.current = holds(server, said.at) ? said.at : lastAt.current
            else if ('back' in said) {
              clearTimeout(silent.current)
              // Not ZonTV's TV layout (it failed to start, or is older than this app).
              if (!said.back) setOver((now) => now ?? { screen: 'menu' })
            } else if (said.word === 'leave') BackHandler.exitApp()
            else if (said.word === 'address') setOver({ screen: 'address' })
            // 'playing' and 'idle' ask for the screen to stay on, which Vega has no way to do for an app
            // (its release notes for 2.0): it keeps it on itself while the web view plays.
          }}
          onError={() => shown.current || fail({ kind: 'unreachable' })}
          onHttpError={({ nativeEvent }: { nativeEvent: { statusCode: number; isMainFrame: boolean } }) => nativeEvent.isMainFrame && fail({ kind: 'status', code: nativeEvent.statusCode })}
          onSslError={(error: { url: string }, answer: { cancel: () => void }) => {
            answer.cancel()
            if (!shown.current && holds(server, error.url)) fail({ kind: 'certificate' })
          }}
          onCloseWindow={() => BackHandler.exitApp()}
        />
      )}
      {(!server || over?.screen === 'address') && (
        <AddressScreen
          before={server ?? undefined}
          onCancel={server ? close : undefined}
          onFound={(origin) => {
            void AsyncStorage.setItem(SERVER_KEY, originText(origin)).catch(() => undefined)
            lastAt.current = undefined
            setServer(origin)
            setOver(undefined)
            open()
          }}
        />
      )}
      {server && over?.screen === 'menu' && (
        <Over title="ZonTV" text={originLabel(server)}>
          <View style={look.row}>
            <Pill first label={t.back} onPress={close} />
            <Pill
              label={t.reload}
              onPress={() => {
                setOver(undefined)
                open()
              }}
            />
            <Pill label={t.change} onPress={() => setOver({ screen: 'address' })} />
            <Pill label={t.leave} onPress={() => BackHandler.exitApp()} />
          </View>
        </Over>
      )}
      {server && problem && (
        <Over title={t.away} text={told(problem, server)}>
          <View style={look.row}>
            <Pill first label={t.retry} onPress={() => open(lastAt.current)} />
            <Pill label={t.change} onPress={() => setOver({ screen: 'address' })} />
            <Pill label={t.leave} onPress={() => BackHandler.exitApp()} />
          </View>
        </Over>
      )}
    </View>
  )
}

function told(problem: Problem, server: Origin): string {
  const at = originLabel(server)
  switch (problem.kind) {
    case 'unreachable':
      return t.unreachable(at)
    case 'status':
      return t.status(at, problem.code)
    case 'certificate':
      return t.certificate(at)
    case 'moved':
      return t.moved(originText(server), problem.to)
  }
}

const styles = StyleSheet.create({
  // Black from the start: the web view shows its background until the page is there.
  page: { flex: 1, backgroundColor: GROUND },
})
