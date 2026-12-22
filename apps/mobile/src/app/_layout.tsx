import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client'
import { Toaster, ZonProvider, zonFonts } from '@zonsh/ui-native'
import { ZonStack } from '@zonsh/ui-native/navigation'
import { useFonts } from 'expo-font'
import { DarkTheme, ThemeProvider, useRouter, useSegments } from 'expo-router'
import * as SplashScreen from 'expo-splash-screen'
import { StatusBar } from 'expo-status-bar'
import { useEffect, useRef } from 'react'
import { Dimensions } from 'react-native'
import { GestureHandlerRootView } from 'react-native-gesture-handler'
import { KeyboardProvider } from 'react-native-keyboard-controller'
import { SafeAreaProvider } from 'react-native-safe-area-context'
import { ConnectionNotice } from '../components/ConnectionNotice'
import { TitleMenu } from '../components/TitleMenu'
import { persistOptions, queryClient } from '../lib/queryClient'
import { loadProfileLanguage } from '../lib/library'
import { usePicked } from '../lib/picked'
import { useSession } from '../lib/session'
import { colors, DESIGN } from '../theme'

void SplashScreen.preventAutoHideAsync()

/**
 * A phone's pages stay upright and only the player turns, as every film app's: iOS doesn't turn a
 * screen back by itself once the player has laid it on its side. A tablet turns freely.
 */
const PHONE = Math.min(Dimensions.get('screen').width, Dimensions.get('screen').height) < 600

/** The ground behind every screen and transition, so the fade into the player shows no other tone. */
const GROUND = colors.background

/**
 * Navigation's own theme, dark on the same ground: react-navigation's default is light grey, and
 * the stack's container shows it during a push or the fade into the player. ZonStack paints the
 * screens themselves.
 */
const NAVIGATION_THEME = { ...DarkTheme, colors: { ...DarkTheme.colors, background: GROUND, card: GROUND } }

/**
 * Who may see what: signed out, only the sign-in; with several people signed in here, a fresh
 * start, or a sign-out, asks who's watching first (lib/picked.ts).
 */
function useGate(ready: boolean) {
  const current = useSession((s) => s.current)
  const several = useSession((s) => s.profiles.length > 1)
  const ask = usePicked((s) => s.ask || (several && !s.picked))
  const [screen] = useSegments()
  const router = useRouter()
  const before = useRef<string | null | undefined>(undefined)
  useEffect(() => {
    if (!ready) return
    const changed = before.current !== undefined && current !== before.current
    before.current = current
    if (!current) {
      if (screen !== 'sign-in') router.replace('/sign-in')
    } else if (ask) {
      if (screen !== 'profiles' && screen !== 'sign-in') router.replace('/profiles')
    } else if (changed) {
      // A new profile is a new app: nothing of the last one's pages is left behind.
      router.dismissTo('/')
    }
  }, [ready, current, ask, screen, router])
}

export default function RootLayout() {
  // The fonts are built into the app (app.json, expo-font's plugin): loading them here only
  // registers them where a build doesn't have them yet (Expo Go, an older dev build), and the
  // first screen doesn't wait for it.
  useFonts(zonFonts)
  const ready = useSession((s) => s.ready)
  useGate(ready)
  const current = useSession((s) => s.current)
  useEffect(() => {
    if (ready) void SplashScreen.hideAsync()
  }, [ready])
  useEffect(() => {
    // On start, after a sign-in and on a switch: the profile's language may have changed on another device.
    if (ready && current) void loadProfileLanguage(queryClient)
  }, [ready, current])
  if (!ready) return null
  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: GROUND }}>
      <SafeAreaProvider>
        <KeyboardProvider statusBarTranslucent navigationBarTranslucent preserveEdgeToEdge>
          <PersistQueryClientProvider client={queryClient} persistOptions={persistOptions}>
            <ZonProvider scheme="dark" design={DESIGN}>
              <StatusBar style="light" />
              <ThemeProvider value={NAVIGATION_THEME}>
                <ZonStack screenOptions={{ contentStyle: { backgroundColor: GROUND }, orientation: PHONE ? 'portrait_up' : 'default' }}>
                  <ZonStack.Screen name="(tabs)" options={{ animation: 'fade' }} />
                  <ZonStack.Screen name="profiles" options={{ animation: 'fade' }} />
                  <ZonStack.Screen
                    name="watch/[id]"
                    options={{
                      presentation: 'fullScreenModal',
                      animation: 'fade',
                      orientation: 'landscape',
                      // Nothing over the picture: no clock, no navigation bar, no home indicator.
                      statusBarHidden: true,
                      navigationBarHidden: true,
                      autoHideHomeIndicator: true,
                    }}
                  />
                </ZonStack>
                <TitleMenu />
                <ConnectionNotice />
                <Toaster />
              </ThemeProvider>
            </ZonProvider>
          </PersistQueryClientProvider>
        </KeyboardProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  )
}
