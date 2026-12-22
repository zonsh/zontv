import { useCallback, useRef, useState } from 'react'
import { StyleSheet, TVFocusGuideView, View } from 'react-native'
import { pageBack, type Zone } from '../lib/back'
import type { Host } from '../lib/focus'
import { useBack } from '../lib/navigation'
import { Screen } from '../components/Screen'
import { TopBar, type Place, type TopBarHandle } from '../components/TopBar'
import type { PageHandle } from '../components/RowsPage'
import { Browse, Home, MyList } from './Pages'
import { Search } from './Search'
import { Settings } from './Settings'

/**
 * The places of the menu, under it. One visited stays as it was left, out of sight and out of the
 * focus's reach (unseen, not unmounted), so going back to it is instant and finds the same card.
 */
export function Main() {
  const [here, setHere] = useState<Place>('home')
  const [visited, setVisited] = useState<Place[]>(['home'])
  const [zone, setZone] = useState<Zone>('top')
  const [inBar, setInBar] = useState(false)
  const bar = useRef<TopBarHandle>(null)
  // Where Down from the menu comes in, on the pages with nothing under every name of it.
  const [search, setSearch] = useState<Host | null>(null)
  const [settings, setSettings] = useState<Host | null>(null)
  const entry = here === 'search' ? search : here === 'settings' ? settings : null
  const pages = useRef<Partial<Record<Place, PageHandle | null>>>({})

  const choose = useCallback((place: Place) => {
    setHere(place)
    setVisited((all) => (all.includes(place) ? all : [...all, place]))
    setZone('top')
  }, [])
  const home = here === 'home'
  useBack(
    () => {
      const back = pageBack({ zone: inBar ? 'bar' : zone, home, hasTop: pages.current[here]?.hasTop ?? false })
      if (back === 'toTop' && pages.current[here]?.toTop()) return true
      if (back === 'toHome') {
        choose('home')
        bar.current?.focus('home')
        return true
      }
      if (back === 'leave') return false
      bar.current?.focus(here)
      return true
    },
    // tvOS must know before the press: pageBack's `leave`.
    { leaves: inBar && home },
  )

  const page = (place: Place) => {
    const ref = (handle: PageHandle | null) => {
      pages.current[place] = handle
    }
    const shared = { ref, onZone: setZone }
    if (place === 'home') return <Home {...shared} />
    if (place === 'shows') return <Browse kind="series" {...shared} />
    if (place === 'movies') return <Browse kind="movie" {...shared} />
    if (place === 'myList') return <MyList {...shared} />
    if (place === 'search') return <Search entry={setSearch} />
    return <Settings entry={setSettings} />
  }
  return (
    <Screen>
      {visited.map((place) => (
        <View key={place} style={[StyleSheet.absoluteFill, place !== here && styles.away]}>
          {page(place)}
        </View>
      ))}
      {/* Only while the menu has the focus: on the way up it would send it back down. */}
      {inBar && entry && <TVFocusGuideView destinations={[entry]} style={styles.into} />}
      <TopBar ref={bar} here={here} onChoose={choose} onFocusChange={setInBar} />
    </Screen>
  )
}

const styles = StyleSheet.create({
  // Not `display: none`: its pictures would be let go, and it would come back black for a moment.
  away: { opacity: 0 },
  into: { position: 'absolute', top: 134, left: 0, right: 0, height: 12 },
})
