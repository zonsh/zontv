import { Avatar } from '@zonsh/ui'
import { SearchIcon, SettingsIcon } from 'licht-icons/react'
import { Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { Link, Outlet, useLocation, useNavigate, useNavigationType } from 'react-router'
import { TvMark } from '../components/TvLogo'
import { useT } from '../i18n'
import { cutTo, glideClass, markOver, NOWHERE } from '../lib/glide'
import { avatarUrl, useMe, useProfileSettings } from '../lib/profile'
import { browsePath, SEARCH_PATH } from '../lib/routes'
import { useSession } from '../lib/session'
import { inTvApp, isTvLite } from './detect'
import { askExit } from './exit'
import { ExitPrompt } from './ExitPrompt'
import { focus, installRemote, keepGuard, leavePage, move, noteLeaving, useBack } from './spatial'

/** The remote's keys for every page, the player's included (it takes Back to leave). */
export function TvRemote() {
  const navigate = useNavigate()
  const location = useLocation()
  const how = useNavigationType()
  // Every page gets its guard against the browser's own step back (spatial.ts).
  useEffect(() => keepGuard(how), [location.key, how])
  useEffect(
    () =>
      installRemote(() => {
        // The first page has nothing to go back to: in a TV app, Back asks whether to leave it (as
        // LG and Amazon ask); in a browser it stays there.
        // So does the sign-in page an app opens on: the router counts its entries, and that is still the first.
        const first = inTvApp && (window.history.state as { idx?: number } | null)?.idx === 0
        if (first || location.key === 'default' || location.pathname === '/') return inTvApp ? (askExit(), true) : false
        leavePage((delta) => navigate(delta))
        return true
      }),
    [navigate, location.key, location.pathname],
  )
  return <ExitPrompt />
}

/** Every TV page but the player's: the page, and the menu along its top. */
export function TvShell() {
  const { pathname } = useLocation()
  useProfileSettings()
  // Pages shared with the web scroll with the focus; the TV's own slide what they show instead.
  const shared = pathname === '/server'
  return (
    <div data-tv-page={pathname} className="fixed inset-0 overflow-hidden bg-black text-foreground">
      {/* The TV's own pages fill the screen and slide what they show; a page shared with the web
          (the server's) scrolls here, following the focus. */}
      <div
        data-tv-scroll={shared ? '' : undefined}
        className={`absolute inset-0 animate-[tv-page-in_420ms_var(--ease-glide)] ${shared ? 'overflow-y-auto [scrollbar-width:none]' : 'overflow-hidden'}`}
        key={pathname}
      >
        <Suspense fallback={null}>
          <Outlet />
        </Suspense>
      </div>
      <TopBar />
    </div>
  )
}

interface Place {
  to: string
  label: string
  /** In place of the name. */
  Icon?: typeof SearchIcon
  /** Whether a path is this place (the browse page is two of them). */
  here: (path: string, search: string) => boolean
}

interface BarItem {
  key: string
  to: string
  state?: unknown
  label: string
  /** In place of the name. */
  icon?: ReactNode
  current?: boolean
  /** The profile list opens over the page: the page isn't left. */
  over?: boolean
}

/**
 * The menu as a bar along the top: the mark at the left, and one glass capsule in the middle with
 * search, the places, settings and the profile, each one press or click away. Up from the top of a
 * page reaches it; Down or Back gives the focus back. A place chosen, the focus stays on it: it
 * covers nothing.
 *
 * The focus is a white shape that glides along the capsule. It is a whole second capsule, white with
 * dark names, seen only through that shape: a letter half under its edge is half dark, half light.
 * Colours changed on the names themselves ran beside the shape, white on white for a moment.
 */
function TopBar() {
  const t = useT()
  const { pathname, search } = useLocation()
  const { data: me } = useMe()
  const name = useSession((s) => s.session?.userName)
  // Back, once the page has nothing of its own to step back from (asked last: the shell's is the
  // first registered): from the bar onto the page, as Down does; on Home, where there is nothing to
  // go back to, up to the bar, as on Netflix; Back again there, in a TV app, asks whether to
  // leave it (rather than going round between the bar and the page).
  useBack(
    useCallback(() => {
      const bar = document.querySelector<HTMLElement>('nav[data-tv-return]')
      if (!bar) return false
      if (bar.contains(document.activeElement)) {
        if (pathname === '/' && inTvApp) return (askExit(), true)
        return move('down')
      }
      if (pathname !== '/') return false
      return focus(bar.querySelector<HTMLElement>('[aria-current="page"]'))
    }, [pathname]),
  )
  const places: Place[] = [
    { to: SEARCH_PATH, label: t.nav.search, Icon: SearchIcon, here: (p) => p === SEARCH_PATH },
    { to: '/', label: t.nav.home, here: (p) => p === '/' },
    { to: browsePath({ type: 'series' }), label: t.nav.shows, here: (p, s) => p === '/browse' && s.includes('type=series') },
    { to: browsePath({ type: 'movie' }), label: t.nav.movies, here: (p, s) => p === '/browse' && s.includes('type=movie') },
    { to: '/list', label: t.nav.myList, here: (p) => p === '/list' },
  ]
  const items: BarItem[] = [
    ...places.map(({ to, label, Icon, here }) => ({
      key: to,
      to,
      label,
      current: here(pathname, search),
      icon: Icon ? <Icon className="size-[30px]" aria-hidden /> : undefined,
    })),
    { key: 'settings', to: '/settings', label: t.nav.settings, current: pathname === '/settings', icon: <SettingsIcon className="size-[30px]" aria-hidden /> },
    {
      key: 'profile',
      to: '/profiles',
      state: { from: pathname + search, back: true },
      label: name ?? '',
      over: true,
      icon: <Avatar name={name} src={avatarUrl(me, 96)} className="size-[52px] shrink-0" />,
    },
  ]

  const box = useRef<HTMLDivElement>(null)
  const [here, setHere] = useState(NOWHERE)
  const [lit, setLit] = useState(NOWHERE)
  const at = pathname + search
  useLayoutEffect(() => {
    const el = box.current
    if (!el) return
    const place = () => {
      setHere((was) => markOver(el.querySelector('[aria-current="page"]'), el, was))
      setLit((was) => markOver(document.activeElement, el, was))
    }
    place()
    const watch = new ResizeObserver(place)
    watch.observe(el)
    // From one place to the next nothing has the focus for an instant: not a leaving, or the shape
    // would come in anew there rather than glide.
    const left = (e: FocusEvent) => {
      if (!(e.relatedTarget instanceof Node && el.contains(e.relatedTarget))) place()
    }
    el.addEventListener('focusin', place)
    el.addEventListener('focusout', left)
    return () => {
      watch.disconnect()
      el.removeEventListener('focusin', place)
      el.removeEventListener('focusout', left)
    }
  }, [at])

  // Both layers lay the same things out the same way, so each name lies exactly over itself.
  const cell = (icon?: ReactNode) => `flex h-16 shrink-0 items-center justify-center text-24 font-medium whitespace-nowrap ${icon ? 'w-16' : 'px-7'}`
  return (
    <nav aria-label={t.nav.main} data-tv-group="row" data-tv-return data-tv-enter="up" data-tv-start='[aria-current="page"]' className="pointer-events-none fixed inset-x-0 top-0 z-40 h-[132px]">
      {/* A light shade for the mark over bright artwork (the capsule has its glass), without an edge. */}
      <div
        aria-hidden
        className="absolute inset-x-0 top-0 h-[180px] bg-[linear-gradient(to_bottom,rgb(0_0_0/0.4),rgb(0_0_0/0.28)_30%,rgb(0_0_0/0.13)_60%,rgb(0_0_0/0.04)_82%,transparent)]"
      />
      <span className="absolute top-7 left-(--tv-gutter) flex h-[76px] items-center">
        <TvMark size={36} className="text-foreground" />
      </span>
      <div
        ref={box}
        className={`pointer-events-auto absolute top-7 left-1/2 flex -translate-x-1/2 rounded-full p-1.5 shadow-[inset_0_0_0_1px_rgb(255_255_255/0.08),0_12px_36px_rgb(0_0_0/0.35)] ${isTvLite ? 'bg-[rgb(34_34_38/0.82)]' : 'bg-[rgb(40_40_44/0.55)] backdrop-blur-2xl backdrop-saturate-150'}`}
      >
        {/* The page you're on. */}
        <span aria-hidden style={cutTo(here, 6, 32)} className={`pointer-events-none absolute inset-0 bg-white/14 ${glideClass(here)}`} />
        {items.map(({ key, to, state, label, icon, current, over }) => (
          <Link
            key={key}
            to={to}
            state={state}
            onClick={(e) => {
              if (current) return e.preventDefault()
              if (!over) noteLeaving()
            }}
            data-tv-focus
            aria-current={current ? 'page' : undefined}
            aria-label={icon ? label : undefined}
            className={`relative text-foreground/70 outline-none aria-[current=page]:text-foreground ${cell(icon)}`}
          >
            {icon ?? label}
          </Link>
        ))}
        <div aria-hidden style={cutTo(lit, 6, 32)} className={`pointer-events-none absolute inset-0 flex bg-foreground p-1.5 text-background ${glideClass(lit)}`}>
          {items.map(({ key, label, icon }) => (
            <span key={key} className={cell(icon)}>
              {icon ?? label}
            </span>
          ))}
        </div>
      </div>
    </nav>
  )
}
