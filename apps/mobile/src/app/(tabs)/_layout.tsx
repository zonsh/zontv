import { Tabs, type BottomTabBarProps } from 'expo-router/js-tabs'
import { NavBar, type Place } from '../../components/NavBar'
import { colors } from '../../theme'

/** The places of the menu, each kept as it was left. The menu floats over them (components/NavBar). */
export default function Places() {
  return (
    <Tabs screenOptions={{ headerShown: false, animation: 'fade', sceneStyle: { backgroundColor: colors.background } }} tabBar={(props: BottomTabBarProps) => <Bar {...props} />}>
      {(['index', 'shows', 'films', 'list', 'search', 'you'] satisfies Place[]).map((name) => (
        <Tabs.Screen key={name} name={name} />
      ))}
    </Tabs>
  )
}

function Bar({ state, emitter, navigateToTab }: BottomTabBarProps) {
  const here = state.routes[state.index]
  return (
    <NavBar
      here={(here?.name ?? 'index') as Place}
      onChoose={(place) => {
        const route = state.routes.find((r) => r.name === place)
        if (!route) return
        // Told to the screens too: tapped again, a page goes back to its top (useScrollToTop).
        const event = (emitter.emit as (e: object) => { defaultPrevented?: boolean })({ type: 'tabPress', target: route.key, canPreventDefault: true })
        if (route.key !== here?.key && !event.defaultPrevented) navigateToTab(route.key)
      }}
    />
  )
}
