import { Avatar, Button, Menu, MenuContent, MenuGroup, MenuGroupLabel, MenuItem, MenuSeparator, MenuTrigger } from '@zonsh/ui'
import { ArrowLeftIcon, BookmarkIcon, FilmIcon, HomeIcon, LogOutIcon, SearchIcon, ServerIcon, SettingsIcon, TvIcon, UsersIcon } from 'licht-icons/react'
import { useEffect, useState, useSyncExternalStore, type MouseEvent, type ReactNode } from 'react'
import { Link, useLocation, useNavigate } from 'react-router'
import { useT, type Messages } from '../i18n'
import { avatarUrl, useMe } from '../lib/profile'
import { browsePath, SEARCH_PATH } from '../lib/routes'
import { useSession } from '../lib/session'
import { useMediaQuery } from '../lib/useMediaQuery'
import { useNavSearch, type NavSearch } from '../lib/useNavSearch'
import { Capsule, type CapsuleItem } from './Capsule'
import { NavSearchField } from './NavSearch'
import { TvLogo } from './TvLogo'

const PLACES = {
  home: { label: (t: Messages) => t.nav.home, to: '/', icon: HomeIcon },
  shows: { label: (t: Messages) => t.nav.shows, to: browsePath({ type: 'series' }), icon: TvIcon },
  movies: { label: (t: Messages) => t.nav.movies, to: browsePath({ type: 'movie' }), icon: FilmIcon },
  search: { label: (t: Messages) => t.nav.search, to: SEARCH_PATH, icon: SearchIcon },
  list: { label: (t: Messages) => t.nav.myList, to: '/list', icon: BookmarkIcon },
}
type Place = (typeof PLACES)[keyof typeof PLACES]
/** The capsule at the top, after search. */
const LINKS = [PLACES.home, PLACES.shows, PLACES.movies, PLACES.list]
/** A phone's, under the thumb. */
const TABS = [PLACES.home, PLACES.shows, PLACES.movies, PLACES.search, PLACES.list]

/** From here up the menu is the capsule at the top; below, the one at the bottom (Tailwind's md). */
const WIDE = '(width >= 48rem)'

function isActive(to: string, pathname: string, search: string) {
  const [path, query] = to.split('?')
  if (path !== pathname) return false
  const type = new URLSearchParams(query).get('type')
  return !type || new URLSearchParams(search).get('type') === type
}

/** A place chosen again while on it goes to its top, as in every app with a bar like this. */
function useAgain() {
  const { pathname, search } = useLocation()
  return (to: string) => (e: MouseEvent) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || (to === SEARCH_PATH ? pathname !== to : pathname + search !== to)) return
    e.preventDefault()
    if (to === SEARCH_PATH) document.querySelector<HTMLElement>('[data-nav-search]')?.focus()
    window.scrollTo({ top: 0, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' })
  }
}

const onScroll = (changed: () => void) => {
  window.addEventListener('scroll', changed, { passive: true })
  return () => window.removeEventListener('scroll', changed)
}
/** Whether the page has left its top. Renders only as that changes, not as the page scrolls. */
const useScrolled = () => useSyncExternalStore(onScroll, () => window.scrollY > 24)

/**
 * The top of every page. On a computer or tablet the mark at the left and the glass capsule in the
 * middle, as on the TV: search, the places, settings and the profile. On a phone the logo and the
 * profile, with the places in a capsule at the bottom (TabBar). It stays where it is as the page
 * scrolls; what passes under it sinks into a shade, so the mark stays readable too.
 */
export function NavBar() {
  const t = useT()
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const wide = useMediaQuery(WIDE)
  const scrolled = useScrolled()
  const search = useNavSearch(!wide)
  const again = useAgain()
  // Opened from the home screen there's no browser around it, and so no Back of its own.
  const standalone = useMediaQuery('(display-mode: standalone)')
  const canGoBack = pathname !== '/' && ((window.history.state as { idx?: number } | null)?.idx ?? 0) > 0

  // Ctrl+K or Cmd+K, as on most sites with a search.
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== 'k' || !(e.metaKey || e.ctrlKey) || e.shiftKey || e.altKey) return
      // Not behind a dialog or an open menu.
      if (document.querySelector('[role="dialog"], [role="menu"]')) return
      e.preventDefault()
      const field = document.querySelector<HTMLInputElement>('[data-nav-search]')
      if (field) field.select()
      else if (wide) search.show()
      else navigate(SEARCH_PATH)
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })

  return (
    <header
      // The mark's side takes at least what the mark needs: a capsule that wide moves over rather
      // than under it.
      className="fixed inset-x-0 top-0 z-40 grid h-[calc(env(safe-area-inset-top)+4.25rem)] grid-cols-[1fr_auto] items-center gap-x-3 ps-[calc(env(safe-area-inset-left)+1.5rem)] pe-[calc(env(safe-area-inset-right)+1.5rem)] pt-[env(safe-area-inset-top)] sm:ps-[calc(env(safe-area-inset-left)+2.5rem)] sm:pe-[calc(env(safe-area-inset-right)+2.5rem)] md:grid-cols-[minmax(max-content,1fr)_auto_minmax(max(0px,var(--window-controls-end,0px)-2.5rem),1fr)] lg:ps-[calc(env(safe-area-inset-left)+4rem)] lg:pe-[calc(env(safe-area-inset-right)+4rem)]"
    >
      <div
        aria-hidden
        className={`pointer-events-none absolute inset-x-0 top-0 -z-10 h-[calc(100%+3.5rem)] bg-[linear-gradient(to_bottom,rgb(0_0_0/0.94),rgb(0_0_0/0.88)_calc(100%-5.25rem),rgb(0_0_0/0.5)_calc(100%-2.75rem),rgb(0_0_0/0.14)_calc(100%-1rem),transparent)] transition-opacity duration-300 ${scrolled ? 'opacity-100' : 'opacity-0'}`}
      />
      {/* The Mac app's window (apps/macos) has its buttons over this corner, and says in
          --window-controls how far they reach; Windows' and Linux's (apps/desktop) over the other, in
          --window-controls-end. Anywhere else nothing moves. */}
      <div className="ml-[max(0px,calc(var(--window-controls,0px)-1.5rem))] flex min-w-0 items-center gap-2 sm:ml-[max(0px,calc(var(--window-controls,0px)-2.5rem))] lg:ml-[max(0px,calc(var(--window-controls,0px)-4rem))]">
        {standalone && canGoBack && (
          <Button variant="ghost" size="icon" aria-label={t.player.back} className="-ms-2" onClick={() => navigate(-1)}>
            <ArrowLeftIcon className="rtl:rotate-180" />
          </Button>
        )}
        <TvLogo to="/" onClick={again('/')} mark={wide || search.open} />
        {!wide && search.open && <NavSearchField search={search} className="nav-glass ms-2 h-11 flex-1" />}
      </div>
      {wide ? (
        <TopCapsule search={search} />
      ) : (
        <div className="mr-[max(0px,calc(var(--window-controls-end,0px)-1.5rem))] sm:mr-[max(0px,calc(var(--window-controls-end,0px)-2.5rem))]">
          <Account />
        </div>
      )}
    </header>
  )
}

/** The capsule at the top. */
function TopCapsule({ search }: { search: NavSearch }) {
  const t = useT()
  const { pathname, search: query } = useLocation()
  const again = useAgain()
  const square = 'size-10 shrink-0 pointer-coarse:size-11'
  // The sign and the field are two elements: each comes in at the other's width and grows or shrinks
  // from there (index.css), but only as it is opened or folded, not as a page loads with it open.
  const [was, setWas] = useState(search.open)
  const [moving, setMoving] = useState('')
  if (was !== search.open) {
    setWas(search.open)
    setMoving(search.open ? 'nav-search-opens' : 'nav-search-folds')
  }
  const width = `shrink-0 h-10 pointer-coarse:h-11 ${moving} ${search.open ? 'me-1 w-(--nav-search)' : 'w-10 pointer-coarse:w-11'}`
  const items: CapsuleItem[] = [
    {
      key: 'search',
      size: width,
      face: <SearchIcon className="size-5" aria-hidden />,
      render: (className, face) =>
        search.open ? (
          <NavSearchField search={search} className={width} />
        ) : (
          <button type="button" data-glide data-nav-search-open aria-label={t.nav.search} title={t.nav.search} aria-keyshortcuts="Control+K Meta+K" onClick={search.show} className={className}>
            {face}
          </button>
        ),
    },
    ...LINKS.map((place) => ({
      key: place.to,
      size: 'h-10 shrink-0 px-4 pointer-coarse:h-11',
      face: place.label(t),
      render: (className: string, face: CapsuleItem['face']) => (
        <Link to={place.to} data-glide aria-current={isActive(place.to, pathname, query) ? 'page' : undefined} onClick={again(place.to)} className={className}>
          {face}
        </Link>
      ),
    })),
    {
      key: 'settings',
      size: square,
      face: <SettingsIcon className="size-5" aria-hidden />,
      render: (className, face) => (
        <Link to="/settings" data-glide aria-label={t.nav.settings} title={t.nav.settings} aria-current={pathname === '/settings' ? 'page' : undefined} onClick={again('/settings')} className={className}>
          {face}
        </Link>
      ),
    },
    {
      key: 'profile',
      size: square,
      face: <Face className="size-8 pointer-coarse:size-9" />,
      render: (className, face) => (
        <AccountMenu settings={false}>
          <MenuTrigger data-glide aria-label={t.nav.account} className={className}>
            {face}
          </MenuTrigger>
        </AccountMenu>
      ),
    },
  ]
  return (
    <nav aria-label={t.nav.main}>
      <Capsule items={items} />
    </nav>
  )
}

/** The picture of whoever is watching. */
function Face({ className }: { className?: string }) {
  const name = useSession((s) => s.session?.userName)
  const { data: me } = useMe()
  return <Avatar name={name} src={avatarUrl(me, 96)} className={className} />
}

/** A phone's profile, at the top right. */
function Account() {
  const t = useT()
  return (
    <AccountMenu settings>
      <MenuTrigger className="focus-ring -me-1.5 rounded-full p-1.5" aria-label={t.nav.account}>
        <Face />
      </MenuTrigger>
    </AccountMenu>
  )
}

/** Its menu. `settings` where the capsule has none of its own. */
function AccountMenu({ settings, children }: { settings: boolean; children: ReactNode }) {
  const t = useT()
  const { session, signOut } = useSession()
  const { data: me } = useMe()
  const { pathname, search } = useLocation()
  const navigate = useNavigate()
  return (
    <Menu>
      {children}
      <MenuContent align="end" sideOffset={12}>
        <MenuGroup>
          <MenuGroupLabel>{session?.userName}</MenuGroupLabel>
        </MenuGroup>
        <MenuSeparator />
        <MenuItem onClick={() => navigate('/profiles', { state: { from: pathname + search, back: true } })}>
          <UsersIcon />
          {t.profiles.switch}
        </MenuItem>
        {settings && (
          <MenuItem onClick={() => navigate('/settings')}>
            <SettingsIcon />
            {t.nav.settings}
          </MenuItem>
        )}
        {me?.Policy?.IsAdministrator && (
          <MenuItem onClick={() => navigate('/server')}>
            <ServerIcon />
            {t.server.menu}
          </MenuItem>
        )}
        <MenuItem onClick={() => signOut()}>
          <LogOutIcon />
          {t.nav.signOut}
        </MenuItem>
      </MenuContent>
    </Menu>
  )
}

/**
 * On a phone or a small tablet: the places in a capsule that floats above the bottom edge and the
 * home indicator, its white shape on the page you're on. The page keeps --bottom-nav-h free for it
 * (index.css), which the pages pad their foot with (PAGE_FOOT).
 */
export function TabBar() {
  const t = useT()
  const { pathname, search } = useLocation()
  const again = useAgain()
  const wide = useMediaQuery(WIDE)
  if (wide) return null
  const tab = ({ label, to, icon: Icon }: Place): CapsuleItem => ({
    key: to,
    size: 'h-12 flex-1',
    face: <Icon className="size-6" aria-hidden />,
    render: (className, face) => (
      <Link to={to} data-glide aria-label={label(t)} aria-current={isActive(to, pathname, search) ? 'page' : undefined} onClick={again(to)} className={className}>
        {face}
      </Link>
    ),
  })
  return (
    <nav
      aria-label={t.nav.main}
      data-tabbar
      className="pointer-events-none fixed inset-x-0 bottom-(--tabbar-bottom) z-40 ps-[max(1rem,env(safe-area-inset-left))] pe-[max(1rem,env(safe-area-inset-right))]"
    >
      <Capsule items={TABS.map(tab)} rest className="pointer-events-auto mx-auto max-w-88" />
    </nav>
  )
}
