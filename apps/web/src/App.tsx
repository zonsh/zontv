import { lazy, Suspense, useEffect, useRef, useState, type RefObject } from 'react'
import { Navigate, Outlet, Route, Routes, useLocation, useNavigate, useNavigationType } from 'react-router'
import { LocaleProvider, Toaster, type PartialLocaleMessages } from '@zonsh/ui'
import { CardMenuHost } from './components/CardMenu'
import { ConnectionNotice } from './components/ConnectionNotice'
import { ErrorBoundary } from './components/ErrorBoundary'
import { HaloSpinner } from './components/HaloSpinner'
import { useT } from './i18n'
import { useConnection } from './lib/connection'
import { join, leaveParty, rememberedParty, useParty } from './lib/party'
import { picked } from './lib/picker'
import { useMe, useProfileSettings } from './lib/profile'
import { useNewRelease } from './lib/useNewRelease'
import { useScrollMemory } from './lib/useScrollMemory'
import { NavBar, TabBar } from './components/NavBar'
import { useSession } from './lib/session'
import { Home } from './pages/Home'
import { quietly } from './lib/errors'
import { loadOnce } from './lib/loadOnce'
import { isWatchPath, SEARCH_PATH, WATCH_ROUTE, watchPath } from './lib/routes'
import { isTv } from './tv/detect'

/**
 * Pages other than Home load when first opened, so the first visit downloads only what it shows;
 * once the page is idle they're fetched ahead (see useWarmPages), so opening one doesn't wait.
 * A page whose code still doesn't come reaches the error screen, which offers a reload.
 */
const PAGES = {
  Browse: loadOnce(() => import('./pages/Browse')),
  Details: loadOnce(() => import('./pages/Details')),
  JoinParty: loadOnce(() => import('./pages/JoinParty')),
  Link: loadOnce(() => import('./pages/Link')),
  MyList: loadOnce(() => import('./pages/MyList')),
  Player: loadOnce(() => import('./pages/Player')),
  Search: loadOnce(() => import('./pages/Search')),
  Settings: loadOnce(() => import('./pages/Settings')),
}
const Browse = lazy(() => PAGES.Browse().then((m) => ({ default: m.Browse })))
const Details = lazy(() => PAGES.Details().then((m) => ({ default: m.Details })))
const JoinParty = lazy(() => PAGES.JoinParty().then((m) => ({ default: m.JoinParty })))
const LinkTv = lazy(() => PAGES.Link().then((m) => ({ default: m.Link })))
const MyList = lazy(() => PAGES.MyList().then((m) => ({ default: m.MyList })))
const Player = lazy(() => PAGES.Player().then((m) => ({ default: m.Player })))
const Search = lazy(() => PAGES.Search().then((m) => ({ default: m.Search })))
/**
 * The server's page, which only administrators can open (NavBar shows it to them alone): fetched
 * ahead for them only, so every other profile's phone isn't sent it and its admin tools on each
 * release.
 */
const SERVER_PAGE = loadOnce(() => import('./pages/Server'))
const Server = lazy(() => SERVER_PAGE().then((m) => ({ default: m.Server })))
const Settings = lazy(() => PAGES.Settings().then((m) => ({ default: m.Settings })))
// The TV's layout (src/tv): its own pages where a remote needs them, loaded only on a TV.
const TvShell = lazy(() => import('./tv/TvShell').then((m) => ({ default: m.TvShell })))
const TvRemote = lazy(() => import('./tv/TvShell').then((m) => ({ default: m.TvRemote })))
const TvHome = lazy(() => import('./tv/TvHome').then((m) => ({ default: m.TvHome })))
const TvDetails = lazy(() => import('./tv/TvDetails').then((m) => ({ default: m.TvDetails })))
const TvBrowse = lazy(() => import('./tv/TvBrowse').then((m) => ({ default: m.TvBrowse })))
const TvMyList = lazy(() => import('./tv/TvBrowse').then((m) => ({ default: m.TvMyList })))
const TvSearch = lazy(() => import('./tv/TvSearch').then((m) => ({ default: m.TvSearch })))
const TvSettings = lazy(() => import('./tv/TvSettings').then((m) => ({ default: m.TvSettings })))
const TvLogin = lazy(() => import('./tv/TvLogin').then((m) => ({ default: m.TvLogin })))
// Signing in, and choosing a profile: a signed-in device with one profile never shows them, so
// they're neither in the first download nor fetched ahead (not in PAGES). They're asked again
// once like the others all the same: they show on a new device, or when a sign-in ended, often
// while the connection is unsteady.
const LOGIN = loadOnce(() => import('./pages/Login'))
const PROFILES = loadOnce(() => import('./pages/Profiles'))
const SIGN_IN_AGAIN = loadOnce(() => import('./components/SignInAgain'))
const Login = lazy(() => LOGIN().then((m) => ({ default: m.Login })))
const Profiles = lazy(() => PROFILES().then((m) => ({ default: m.Profiles })))
const SignInAgain = lazy(() => SIGN_IN_AGAIN().then((m) => ({ default: m.SignInAgain })))

/** The other pages, fetched once the first one has shown and the browser has a moment. */
function useWarmPages(admin: boolean) {
  useEffect(() => {
    const pages = admin ? [...Object.values(PAGES), SERVER_PAGE] : Object.values(PAGES)
    // A page already fetched isn't fetched again (loadOnce), when `admin` comes in later.
    const warm = () => pages.forEach((load) => void load().catch(() => undefined))
    if ('requestIdleCallback' in window) {
      const id = requestIdleCallback(warm, { timeout: 5_000 })
      return () => cancelIdleCallback(id)
    }
    const timer = setTimeout(warm, 3_000)
    return () => clearTimeout(timer)
  }, [admin])
}

/**
 * Everything but signing in needs a profile. A visit to a device with more than one starts at
 * "Who's watching?", then goes where it was headed.
 */
function RequireSession() {
  const session = useSession((s) => s.session)
  const count = useSession((s) => s.profiles.length)
  const signedOut = useConnection((s) => s.signedOut)
  const { pathname, search } = useLocation()
  // A link opened while nobody is signed in goes on to its page afterwards.
  if (!session) return <Navigate to={count ? '/profiles' : '/login'} replace state={{ from: pathname + search }} />
  if (count > 1 && !picked()) return <Navigate to="/profiles" replace state={{ from: pathname + search }} />
  // The server stopped taking this profile's sign-in: sign in again here, then on where it was.
  if (signedOut)
    return (
      <Suspense fallback={null}>
        <SignInAgain />
      </Suspense>
    )
  return (
    <>
      <PartyNavigator />
      <Outlet />
    </>
  )
}

/** Give up waiting for a new page's heading after this long (a page still loading its code). */
const HEADING_WAIT_MS = 3000

/**
 * Whether focus went with the old page: on nothing, or on what's no longer there. Focus that is
 * somewhere still (the header's search field being typed in, a header link) stays where it is.
 */
function focusLost(): boolean {
  const active = document.activeElement
  return !active || active === document.body || !active.isConnected
}

/**
 * Says a page's name to a screen reader through a polite live region. Emptied first and filled a
 * moment later, so the same name said twice (Shows, then Shows again) is still heard.
 */
function announce(region: HTMLElement | null, text: string | null | undefined) {
  if (!region || !text?.trim()) return
  region.textContent = ''
  setTimeout(() => {
    region.textContent = text.trim()
  }, 100)
}

/**
 * A new page takes the focus at its heading, as a page load would put a reader at its top: the
 * link that was pressed is gone with the old page, and focus would drop to the document's start.
 * A page with no heading (yet) takes it on the page itself. Only on a new path, not a new search
 * on the same one; not on the first page, nor going back (the scroll memory puts the reader where
 * they were).
 *
 * Where focus stays (a header link, a tab, the account menu's trigger: still there), the page
 * changes under it, so its heading is said instead (`announcer`), or its title without one.
 */
function useFocusOnNavigation(content: RefObject<HTMLElement | null>, announcer: RefObject<HTMLElement | null>) {
  const { pathname } = useLocation()
  const navigation = useNavigationType()
  const first = useRef(true)
  useEffect(() => {
    if (first.current) {
      first.current = false
      return
    }
    const root = content.current
    if (!root || navigation === 'POP') return
    const focus = () => {
      const heading = root.querySelector<HTMLElement>('h1')
      // Somewhere else by now (typing on in the search field, a header link): left there, and the
      // new page said once its heading is in.
      if (!focusLost()) {
        // Typing in the header's search field: the search page says what it found itself (its
        // status line), not a heading for the term as it was a moment into typing.
        if (pathname === SEARCH_PATH && document.activeElement?.hasAttribute('data-nav-search')) return true
        if (!heading) return false
        announce(announcer.current, heading.textContent)
        return true
      }
      if (!heading) return false
      heading.tabIndex = -1
      heading.focus({ preventScroll: true })
      return true
    }
    if (focus()) return
    // A page whose code is still coming: its heading as soon as it's there, and then the wait ends
    // (else the page would be said twice, its heading and then its title).
    const watch = new MutationObserver(() => {
      if (!focus()) return
      watch.disconnect()
      clearTimeout(timer)
    })
    watch.observe(root, { childList: true, subtree: true })
    const timer = setTimeout(() => {
      watch.disconnect()
      if (focusLost()) root.focus({ preventScroll: true })
      else announce(announcer.current, document.title)
    }, HEADING_WAIT_MS)
    return () => {
      watch.disconnect()
      clearTimeout(timer)
    }
    // A new path only: the navigation's type is read, not watched (a search refined in place
    // replaces the entry, and that's no new page).
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- see above
  }, [pathname, content, announcer])
}

/** The header stays mounted across pages (its search field keeps its state); each page starts fresh. */
function Shell() {
  const t = useT()
  const { pathname } = useLocation()
  const content = useRef<HTMLDivElement>(null)
  const announcer = useRef<HTMLParagraphElement>(null)
  useProfileSettings()
  useScrollMemory()
  useFocusOnNavigation(content, announcer)
  return (
    <>
      {/* The first stop for Tab: past the logo, the links, search and the account menu. */}
      <a
        href="#content"
        onClick={(e) => {
          e.preventDefault()
          content.current?.focus()
        }}
        className="sr-only focus-visible:not-sr-only focus-visible:fixed focus-visible:top-3 focus-visible:left-3 focus-visible:z-60 focus-visible:rounded-full focus-visible:bg-foreground focus-visible:px-5 focus-visible:py-2.5 focus-visible:text-15 focus-visible:font-medium focus-visible:text-background focus-visible:outline-none"
      >
        {t.nav.skipToContent}
      </a>
      {/* The new page's name, where focus stayed on what opened it (useFocusOnNavigation). */}
      <p ref={announcer} aria-live="polite" className="sr-only" />
      <NavBar />
      <TabBar />
      <ConnectionNotice />
      {/* The one menu of every card on the page, mounted once a card first asks for it. */}
      <CardMenuHost>
        <div id="content" ref={content} tabIndex={-1} className="outline-none">
          {/* Each page fades in as it opens, as the streaming apps' do: opacity only, so nothing on
              it moves and its fixed parts stay where they are. */}
          <div key={pathname} className="animate-[page-in_280ms_var(--ease-glide)] motion-reduce:animate-none">
            {/* A page not loaded yet: the bars stay, and it appears as soon as it has come. */}
            <Suspense fallback={null}>
              <Outlet />
            </Suspense>
          </div>
        </div>
      </CardMenuHost>
    </>
  )
}

/**
 * A watch party moves everyone's player: to what the group plays, as it changes. Leaving the
 * player leaves the party; a reload in the player joins it again.
 */
function PartyNavigator() {
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const groupId = useParty((s) => s.groupId)
  const playing = useParty((s) => s.queue?.itemId)
  const inPlayer = isWatchPath(pathname)
  useEffect(() => {
    const again = rememberedParty()
    if (again && !useParty.getState().groupId && isWatchPath(pathname)) void join(again).catch(quietly('joining the watch party again'))
    // Once, at the start.
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- see above
  }, [])
  useEffect(() => {
    if (!groupId || !playing || pathname === watchPath(playing)) return
    if (inPlayer || pathname.startsWith('/party/')) navigate(watchPath(playing), { replace: true })
  }, [groupId, playing, pathname, inPlayer, navigate])
  useEffect(() => {
    if (groupId && !inPlayer && !pathname.startsWith('/party/')) void leaveParty()
  }, [groupId, inPlayer, pathname])
  return null
}

/** One player for every title it plays, so the next episode keeps full screen, the volume and the keys. */
function Watch() {
  return <Player />
}

export default function App() {
  const t = useT()
  const session = useSession((s) => s.session)
  const profiles = useSession((s) => s.profiles.length > 0)
  const location = useLocation()
  useNewRelease()
  useWarmPages(!!useMe().data?.Policy?.IsAdministrator)

  useEffect(() => {
    document.documentElement.lang = t.locale
  }, [t])
  const zonMessages = useZonMessages(t.locale)
  return (
    // zon/ui's own words (a dialog's close, the toasts' region, empty lists) in the app's language.
    <LocaleProvider locale={t.locale} messages={zonMessages}>
      {/* Any navigation clears a crash, even to the same path ("Back home" from Home). */}
      <ErrorBoundary resetKey={location.key}>
        <Toaster />
        {isTv && (
          <Suspense fallback={null}>
            <TvRemote />
          </Suspense>
        )}
        <Routes>
          {/* "Add profile" signs in a second profile while one is watching. */}
          <Route
            path="/login"
            element={
              session && !location.search.includes('add') ? (
                <Navigate to={(location.state as { from?: string } | null)?.from ?? '/'} replace />
              ) : (
                <Suspense fallback={null}>{isTv ? <TvLogin /> : <Login />}</Suspense>
              )
            }
          />
          <Route
            path="/profiles"
            element={
              session || profiles ? (
                <Suspense fallback={null}>
                  <Profiles />
                </Suspense>
              ) : (
                <Navigate to="/login" replace />
              )
            }
          />
          <Route element={<RequireSession />}>
            <Route
              path={WATCH_ROUTE}
              element={
                <Suspense
                  fallback={
                    <div className="fixed inset-0 flex items-center justify-center bg-black text-foreground">
                      <HaloSpinner label={t.player.loading} />
                    </div>
                  }
                >
                  <Watch />
                </Suspense>
              }
            />
            {/* A phone approving a TV's sign-in (its QR code leads here). */}
            <Route
              path="/link"
              element={
                <Suspense fallback={null}>
                  <LinkTv />
                </Suspense>
              }
            />
            <Route
              path="/party/:id"
              element={
                <Suspense fallback={null}>
                  <JoinParty />
                </Suspense>
              }
            />
            <Route
              element={
                isTv ? (
                  <Suspense fallback={null}>
                    <TvShell />
                  </Suspense>
                ) : (
                  <Shell />
                )
              }
            >
              <Route index element={isTv ? <TvHome /> : <Home />} />
              <Route path="/title/:id" element={isTv ? <TvDetails /> : <Details />} />
              <Route path="/browse" element={isTv ? <TvBrowse /> : <Browse />} />
              <Route path="/list" element={isTv ? <TvMyList /> : <MyList />} />
              <Route path="/search" element={isTv ? <TvSearch /> : <Search />} />
              <Route path="/settings" element={isTv ? <TvSettings /> : <Settings />} />
              <Route path="/server" element={<Server />} />
            </Route>
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </ErrorBoundary>
    </LocaleProvider>
  )
}

/** zon/ui's German, fetched once German is chosen (English is its default, built in). */
function useZonMessages(locale: string) {
  const [german, setGerman] = useState<PartialLocaleMessages>()
  useEffect(() => {
    if (locale !== 'de' || german) return
    void import('@zonsh/ui/messages/de').then((m) => setGerman(m.de)).catch(() => undefined)
  }, [locale, german])
  return locale === 'de' ? german : undefined
}
