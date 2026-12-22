import { QueryClientProvider } from '@tanstack/react-query'
import * as SplashScreen from 'expo-splash-screen'
import { useEffect } from 'react'
import { StyleSheet, View } from 'react-native'
import { Navigator } from './components/Navigator'
import { ConnectionNotice } from './components/Notice'
import { loadProfileLanguage } from './lib/library'
import { usePicked } from './lib/picked'
import { queryClient } from './lib/queryClient'
import { useSession } from './lib/session'
import { Main } from './screens/Main'
import { Profiles } from './screens/Profiles'
import { SignIn } from './screens/SignIn'
import { Title } from './screens/Title'
import { Watch } from './screens/Watch'

void SplashScreen.preventAutoHideAsync()

const SCREENS = { Main, Profiles, SignIn, Title, Watch }

export default function App() {
  const { ready, current, session } = useSession()
  const several = useSession((s) => s.profiles.length > 1)
  // A fresh start with several profiles, or a sign-out, asks who's watching first (lib/picked.ts).
  const asked = usePicked((s) => s.ask || (several && !s.picked))
  useEffect(() => {
    if (ready) void SplashScreen.hideAsync()
  }, [ready])
  useEffect(() => {
    if (ready && current) void loadProfileLanguage(queryClient)
  }, [ready, current])

  if (!ready) return null
  const ask = !!session && asked
  return (
    <QueryClientProvider client={queryClient}>
      <View style={styles.app}>
        {/* A new profile is a new app: nothing of the last one's pages is left behind. */}
        <Navigator key={session ? (ask ? 'ask' : session.userId) : 'nobody'} initial={[session ? (ask ? 'Profiles' : 'Main') : 'SignIn']} screens={SCREENS} />
        <ConnectionNotice />
      </View>
    </QueryClientProvider>
  )
}

const styles = StyleSheet.create({ app: { flex: 1, backgroundColor: '#000' } })
