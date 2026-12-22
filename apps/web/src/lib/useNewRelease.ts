import { useEffect } from 'react'
import { useLocation } from 'react-router'
import { isWatchPath } from './routes'

/** How often an open page asks whether a newer release is out. */
const EVERY_MS = 5 * 60_000

/**
 * The build this page runs, by the entry script its index.html names (none while developing). On an
 * older TV, whose build is another (old/index.ts), what index.html named stands unread in a <noscript>.
 */
function entryScript(html: Document | string): string | undefined {
  if (typeof html !== 'string')
    return html.querySelector('script[type="module"][src*="/assets/index-"]')?.getAttribute('src') ?? entryScript(html.querySelector('noscript')?.textContent ?? '')
  return html.match(/<script[^>]*type="module"[^>]*src="([^"]*\/assets\/index-[^"]*)"/)?.[1]
}

const running = entryScript(document)
let newer = false

async function check() {
  if (newer || document.hidden) return
  try {
    const response = await fetch(import.meta.env.BASE_URL, { cache: 'no-store' })
    const latest = response.ok ? entryScript(await response.text()) : undefined
    newer = !!latest && latest !== running
  } catch {
    // Offline for a moment: the next check will tell.
  }
}

/**
 * A page left open keeps the build it loaded, through every page and episode after it, so a
 * release would only reach it once someone reloads. It asks now and then; once a newer release
 * is out, the next page change loads that page afresh, in the new build. Never into the player
 * or within it: a page loaded afresh may not play sound by itself (Safari waits for a click),
 * and fullscreen would end; the first page after the player loads the new build.
 */
export function useNewRelease() {
  const { pathname } = useLocation()
  useEffect(() => {
    if (!running) return
    const timer = setInterval(check, EVERY_MS)
    document.addEventListener('visibilitychange', check)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', check)
    }
  }, [])
  useEffect(() => {
    if (newer && !document.fullscreenElement && !isWatchPath(pathname)) location.reload()
  }, [pathname])
}
