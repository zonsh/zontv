import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { createProxyServer } from 'http-proxy-3'
import { homeAddressOf, listenAtHome, serveAtHome, serveHomeAddresses } from './atHome.ts'
import { keepAccounts, serveAccount, serveSignIn, serveSignOut } from './accounts.ts'
import { viewerOf } from './auth.ts'
import { forgetTitles, keepCatalog } from './catalog.ts'
import { keepLibrary } from './library.ts'
import { config } from './config.ts'
import { runJobs } from './jobs.ts'
import { serveDiscover } from './discover.ts'
import { serveContinue } from './continue.ts'
import { serveMine } from './mine.ts'
import { serveHome, serveSimilar } from './home.ts'
import { keepPictures, servePicture } from './pictures.ts'
import { PROFILE_PATH, serveProfilePrefs } from './profiles.ts'
import { sees, servePreview, servePreviewList } from './previews.ts'
import { servePushChange, servePushKey, servePushStatus, watchNewEpisodes } from './push.ts'
import { serveSearch } from './search.ts'
import { answered, serveHealth, serveSetup, watchJellyfin } from './setup.ts'
import { serveStatic } from './static.ts'
import { answerSwapped, filmIn, plainPath, swapForJellyfin, unpacked, withheld } from './swap.ts'
import { serveEpisodes, serveFirstEpisode, serveNextUp, serveSeasons } from './titles.ts'
import { serveTvLog } from './tvlog.ts'
import { keepUserData, passedOn } from './userData.ts'

/**
 * The ZonTV server. It serves the built apps, passes /jellyfin/* through to the Jellyfin server
 * (the apps' sign-in, library and playback, as before), and answers what Jellyfin can't from
 * /discover.json and /zontv/*. It takes over from `vite preview`: same port, same settings.
 */

// Some answers take minutes the first time: subtitles pulled out of a whole 4K remux.
const SLOW = 15 * 60_000
const proxy = createProxyServer({ target: config.jellyfin, changeOrigin: true, ws: true, timeout: SLOW, proxyTimeout: SLOW })
proxy.on('error', (err, _req, res) => {
  console.error('jellyfin:', err.message)
  if (res && 'writeHead' in res && !res.headersSent) {
    res.writeHead(502)
    res.end()
  } else if (res && 'destroy' in res) {
    res.destroy()
  }
})

/** What each app on ZonTV's accounts takes packed, for its requests under way (swap.ts). */
const packing = new WeakMap<IncomingMessage, string>()
proxy.on('proxyRes', (answer, req, res) => void answerSwapped(answer, req, res as ServerResponse, packing.get(req) ?? ''))

/** Strips /jellyfin from the path; true when the request was for Jellyfin. */
function forJellyfin(req: IncomingMessage): boolean {
  const url = req.url ?? '/'
  if (url !== '/jellyfin' && !url.startsWith('/jellyfin/') && !url.startsWith('/jellyfin?')) return false
  req.url = url.slice('/jellyfin'.length) || '/'
  // One slash: with two, what follows would read as another server's name wherever it is made an address.
  req.url = `/${req.url.replace(/^[/\\]+/, '')}`
  return true
}

/** Only the named hosts, where some are named (a domain routed here); any host otherwise. */
function hostAllowed(req: IncomingMessage): boolean {
  if (!config.publicHosts.length) return true
  const host = String(req.headers.host ?? '').toLowerCase().replace(/:\d+$/, '')
  return config.publicHosts.includes(host) || host === '127.0.0.1' || host === 'localhost'
}

const assets = serveStatic(config.webDir)

const server = createServer(answer)

function answer(req: IncomingMessage, res: ServerResponse): void {
  // Under the name at home, films only (atHome.ts).
  const home = homeAddressOf(req)
  if (home) return serveAtHome(home, req, res, () => pass(req, res))
  if (!hostAllowed(req)) {
    res.statusCode = 403
    return void res.end('Blocked host')
  }
  pass(req, res)
}

function pass(req: IncomingMessage, res: ServerResponse): void {
  if (forJellyfin(req)) {
    const on = () => (config.accounts ? void withAccounts(req, res) : toJellyfin(req, res, (req.url ?? '').split('?')[0] ?? ''))
    if (!config.pictures) return on()
    return void servePicture(req, res).then((served) => served || on(), on)
  }
  const path = (req.url ?? '/').split('?')[0]
  if (config.accounts && path?.startsWith('/zontv/account/')) return void serveAccount(req, res, path.slice('/zontv/account/'.length))
  // Whatever goes wrong with one answer (Jellyfin gone just then) is that answer's trouble, not the server's.
  new Promise((done) => done(serveOwn(req, res, path ?? '/'))).catch((err: Error) => {
    console.error(`${path}:`, err.message)
    if (!res.headersSent) res.statusCode = 502
    res.end()
  })
}

/** On to Jellyfin, as it came. */
function toJellyfin(req: IncomingMessage, res: ServerResponse, path: string, swapped = false) {
  // What the apps change (progress, watched, the list), taken into ZonTV's own record too.
  if (req.method !== 'GET' && req.method !== 'HEAD') res.on('finish', () => passedOn(req, res.statusCode))
  const pass = () => {
    if (swapped) packing.set(req, unpacked(req))
    proxy.web(req, res, swapped ? { selfHandleResponse: true } : {})
  }
  // The profile's ZonTV settings: kept here, passed on to Jellyfin too.
  if (PROFILE_PATH.test(path)) {
    return void serveProfilePrefs(req, res, swapped).then(
      (served) => served || pass(),
      (err: Error) => {
        console.error('profile:', err.message)
        if (!res.headersSent) res.statusCode = 502
        res.end()
      },
    )
  }
  pass()
}

/**
 * The same with ZonTV's accounts on: a sign-in from an app that uses them is answered here, and a
 * profile key goes on as its Jellyfin key. An app with a Jellyfin key passes as ever.
 */
async function withAccounts(req: IncomingMessage, res: ServerResponse) {
  const path = plainPath(req.url)
  try {
    if (await serveSignIn(req, res, path)) return
    const own = { authorization: req.headers.authorization }
    // Who makes a change is found out before it goes on, under the Jellyfin key it goes on with (passedOn).
    if (req.method !== 'GET' && req.method !== 'HEAD') await viewerOf(req)
    // Jellyfin gives a film to anyone who names its id, signed in or not. Through here only to a
    // profile that may see it.
    const film = filmIn(path)
    if (film) {
      const who = await viewerOf(req)
      if (!who || !(await sees(who, film))) {
        res.statusCode = who ? 404 : 401
        return void res.end()
      }
    }
    const swap = await swapForJellyfin(req)
    if (swap === undefined) return toJellyfin(req, res, (req.url ?? '').split('?')[0] ?? '')
    if (swap === false || withheld(path)) {
      res.statusCode = swap ? 403 : 401
      return void res.end()
    }
    // Signing out: the device's keys for this profile end with the Jellyfin key.
    if (req.method === 'POST' && /^\/Sessions\/Logout$/i.test(path)) {
      req.headers.authorization = own.authorization
      return void (await serveSignOut(req, res))
    }
    toJellyfin(req, res, path, true)
  } catch (err) {
    console.error('account:', (err as Error).message)
    if (!res.headersSent) res.statusCode = 502
    res.end()
  }
}

/** The ZonTV server's own answers. */
function serveOwn(req: IncomingMessage, res: ServerResponse, path: string): void | Promise<void> {
  if (path === '/discover.json' && req.method === 'GET') return serveDiscover(req, res)
  if (path === '/zontv/home' && req.method === 'GET') return serveHome(req, res)
  if (path === '/zontv/search' && req.method === 'GET') return serveSearch(req, res)
  if (path === '/zontv/at-home' && req.method === 'GET') return serveHomeAddresses(req, res)
  if (path === '/zontv/push/key' && req.method === 'GET') return servePushKey(req, res)
  if (path === '/zontv/push/status' && req.method === 'GET') return servePushStatus(req, res)
  if ((path === '/zontv/push/subscribe' || path === '/zontv/push/unsubscribe') && req.method === 'POST') return servePushChange(req, res, path.endsWith('/subscribe'))
  const show = path?.match(/^\/zontv\/shows\/([0-9a-f]{32})\/(seasons|episodes|next|first)$/)
  if (show && req.method === 'GET') return { seasons: serveSeasons, episodes: serveEpisodes, next: serveNextUp, first: serveFirstEpisode }[show[2] as 'seasons'](req, res, show[1]!)
  if (path === '/zontv/continue' && req.method === 'GET') return serveContinue(req, res)
  if (path === '/zontv/tvlog' && req.method === 'POST') return serveTvLog(req, res)
  if ((path === '/zontv/favorites' || path === '/zontv/history') && req.method === 'GET') return serveMine(req, res, path.slice(7) as 'favorites')
  const like = path?.match(/^\/zontv\/similar\/([0-9a-f]{32})$/)
  if (like && req.method === 'GET') return serveSimilar(req, res, like[1]!)
  if (path === '/zontv/health' && req.method === 'GET') return serveHealth(res)
  if (path === '/zontv/previews' && req.method === 'GET') return servePreviewList(req, res)
  const clip = path?.match(/^\/zontv\/preview\/([0-9a-f]{32})$/)
  if (clip && (req.method === 'GET' || req.method === 'HEAD')) return servePreview(req, res, clip[1]!)
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.statusCode = 405
    return void res.end()
  }
  // Until Jellyfin has answered once, a page says what's missing instead of an app that can't do anything.
  if (!answered() && serveSetup(req, res, path ?? '/')) return
  return assets(req, res)
}

server.on('upgrade', (req, socket, head) => {
  if (homeAddressOf(req) || !hostAllowed(req) || !forJellyfin(req)) return void socket.destroy()
  if (!config.accounts) return proxy.ws(req, socket, head)
  // Jellyfin's socket, asked for with a profile key: with its Jellyfin key.
  swapForJellyfin(req).then(
    (swap) => (swap === false ? socket.destroy() : proxy.ws(req, socket, head)),
    () => socket.destroy(),
  )
})

watchNewEpisodes()
keepAccounts()
keepPictures()
void keepLibrary()
  .then(() => keepCatalog())
  .then(() => keepUserData())
setInterval(forgetTitles, 5 * 60_000).unref()
watchJellyfin()
runJobs()

server.listen(config.port, config.host, () => {
  console.log(`zontv server on http://${config.host}:${config.port}, Jellyfin at ${config.jellyfin}`)
})

const atHome = listenAtHome(answer)

const stop = () => {
  atHome?.close()
  server.close(() => process.exit(0))
}
process.on('SIGTERM', stop)
process.on('SIGINT', stop)
