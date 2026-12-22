import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ComponentType, type ReactNode } from 'react'
import { BackHandler, StyleSheet, View } from 'react-native'
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated'
import { answer, Front, join, Navigation, useGo, type Go, type ScreenProps } from '../lib/navigation'
import { popped, pushed, replaced, route, type Route, type ScreenName, type Target } from '../lib/stack'

/** How long one screen takes to come in over another. */
const CHANGE_MS = 320

/**
 * The app's own stack of screens, rather than UIKit's (react-native-screens). A
 * UINavigationController on tvOS takes the remote's Back for itself and leaves the screen at once,
 * and nothing in JavaScript can stop it: a page couldn't go up to its buttons first, nor the
 * player put its controls away. Here Back is only ever what `useBack` says.
 */

export function Navigator({ initial, screens }: { initial: Target; screens: { [N in ScreenName]: ComponentType<ScreenProps<N>> } }) {
  const [stack, setStack] = useState<Route[]>(() => [route(...initial)])
  const depth = useRef(1)
  useLayoutEffect(() => {
    depth.current = stack.length
  }, [stack])
  const go = useMemo<Go>(
    () => ({
      navigate: (...target) => setStack((s) => pushed(s, route(...target))),
      replace: (...target) => setStack((s) => replaced(s, route(...target))),
      reset: (...target) => setStack([route(...target)]),
      goBack: () => setStack(popped),
      canGoBack: () => depth.current > 1,
    }),
    [],
  )
  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', answer)
    return () => subscription.remove()
  }, [])
  return (
    <Navigation value={go}>
      {stack.map((r, i) => {
        const Shown = screens[r.name] as ComponentType<{ params: Route['params'] }>
        return (
          <Scene key={r.key} front={i === stack.length - 1} first={i === 0}>
            <Shown params={r.params} />
          </Scene>
        )
      })}
    </Navigation>
  )
}

/**
 * One screen's place. Covered, it stays as it was left, out of sight and of the focus's reach
 * once what covers it has come in: going back finds it at once, scrolled where it was.
 */
function Scene({ front, first, children }: { front: boolean; first: boolean; children: ReactNode }) {
  const [covered, setCovered] = useState(false)
  if (front && covered) setCovered(false)
  useEffect(() => {
    if (front) return
    const timer = setTimeout(() => setCovered(true), CHANGE_MS)
    return () => clearTimeout(timer)
  }, [front])
  const { goBack } = useGo()
  // What's left when nothing on the screen has a step of its own. Before the screen's own
  // (a layout effect), so theirs are asked first.
  useLayoutEffect(() => (front ? join({ take: () => (goBack(), true), leaves: first }) : undefined), [front, first, goBack])
  return (
    <Animated.View entering={first ? undefined : FadeIn.duration(CHANGE_MS)} exiting={FadeOut.duration(CHANGE_MS)} style={[StyleSheet.absoluteFill, covered && styles.covered]}>
      <Front value={front}>
        <View style={styles.ground}>{children}</View>
      </Front>
    </Animated.View>
  )
}

const styles = StyleSheet.create({ covered: { opacity: 0 }, ground: { flex: 1, backgroundColor: '#000' } })
