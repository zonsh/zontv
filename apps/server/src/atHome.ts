import { createHmac, randomBytes, X509Certificate } from 'node:crypto'
import { readFileSync } from 'node:fs'
import type { IncomingMessage, RequestListener, ServerResponse } from 'node:http'
import { createServer, type Server } from 'node:https'
import { createSecureContext } from 'node:tls'
import { viewerOf } from './auth.ts'
import { config } from './config.ts'

/*
 * Films straight over the home network (docs/at-home.md). Off unless ZONTV_HOME_URL is set: a
 * second name for this server that leads to its address at home, with a certificate of its own.
 * Apps signed in at the public address are told it, try it, and fetch the films from there where
 * it answers. Under that name only what a film needs is handed out, never the app or a sign-in.
 */

/** What proves this server to an app that was told it at the public address. New with every start. */
const secret = randomBytes(32).toString('hex')

/** The answer to a check at one address: only this server can give it, and it fits no other address or question. */
export const proofOf = (key: string, address: string, nonce: string) => createHmac('sha256', key).update(`${address} ${nonce}`).digest('hex')

const hostOf = (req: IncomingMessage) => String(req.headers.host ?? '').toLowerCase()
const nameOf = (host: string) => host.replace(/:\d+$/, '')

/** The address at home a request came to, by the name it asked for; undefined for every other name. */
export function homeAddressOf(req: IncomingMessage): string | undefined {
  const name = nameOf(hostOf(req))
  return config.home?.addresses.find((address) => new URL(address).hostname === name)
}

/** GET /zontv/at-home, for the signed in only: the addresses at home, and how to know this server there. */
export async function serveHomeAddresses(req: IncomingMessage, res: ServerResponse): Promise<void> {
  res.setHeader('Cache-Control', 'no-store')
  if (!config.home?.addresses.length) {
    res.statusCode = 204
    return void res.end()
  }
  if (!(await viewerOf(req))) {
    res.statusCode = 401
    return void res.end()
  }
  res.setHeader('Content-Type', 'application/json')
  res.end(JSON.stringify({ addresses: config.home.addresses, key: secret }))
}

/** Whether a page may use the address at home: only ZonTV's own, at its public names. */
export function mayAsk(origin: string): boolean {
  try {
    const url = new URL(origin)
    return url.protocol === 'https:' && (config.publicHosts.includes(url.hostname) || (!!config.publicUrl && new URL(config.publicUrl).origin === url.origin))
  } catch {
    return false
  }
}

/**
 * What is handed out at the address at home: a film's bytes (with its subtitles, fonts, stills), how
 * to play it, preview clips. Read as it came, nothing decoded: a path that could mean another one
 * further on (`..`, an encoded slash) is none of these.
 */
export function filmsOnly(method: string | undefined, url: string | undefined): boolean {
  const path = (url ?? '').split('?')[0] ?? ''
  if (path.includes('..')) return false
  if (method === 'POST') return /^\/jellyfin\/Items\/[\w-]+\/PlaybackInfo$/i.test(path)
  if (method !== 'GET' && method !== 'HEAD') return false
  return /^\/jellyfin\/Videos\/[\w-]+(?:\/[\w.-]+)+$/i.test(path) || /^\/zontv\/preview\/[0-9a-f]{32}$/.test(path)
}

/** A request under the name at home; `on` answers what passes, as it would at the public address. */
export function serveAtHome(address: string, req: IncomingMessage, res: ServerResponse, on: () => void): void {
  const { origin } = req.headers
  const refuse = (status: number, text = '') => {
    res.statusCode = status
    res.setHeader('Content-Type', 'text/plain; charset=utf-8')
    res.end(text)
  }
  if (origin) {
    if (!mayAsk(origin)) return refuse(403)
    res.setHeader('Access-Control-Allow-Origin', origin)
    res.setHeader('Vary', 'Origin')
    if (req.method === 'OPTIONS') {
      res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, POST')
      res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type, Range')
      res.setHeader('Access-Control-Max-Age', '7200')
      // Chromium 104 to 141 asks this of a device at home before a page from the internet may use it.
      if (req.headers['access-control-request-private-network']) res.setHeader('Access-Control-Allow-Private-Network', 'true')
      return refuse(204)
    }
    // Settled here: Jellyfin, asked with it, would answer for any page.
    delete req.headers.origin
  }
  const [path, query] = (req.url ?? '/').split(/\?(.*)/s)
  if (req.method === 'GET' && path === '/zontv/at-home/check') {
    const nonce = new URLSearchParams(query).get('nonce') ?? ''
    if (!/^[0-9a-f]{32}$/.test(nonce)) return refuse(400)
    res.setHeader('Content-Type', 'application/json')
    res.setHeader('Cache-Control', 'no-store')
    return void res.end(JSON.stringify({ app: 'zontv', proof: proofOf(secret, address, nonce) }))
  }
  // Opened by hand, to see whether it is reached at all.
  if (req.method === 'GET' && path === '/') return refuse(200, 'ZonTV answers here. Films come this way at home; open ZonTV itself at its usual address.\n')
  if (!filmsOnly(req.method, req.url)) return refuse(404)
  on()
}

/** Who a request says it came through: believed from a proxy, not from whoever connects here directly. */
const SAID = ['x-forwarded-for', 'x-forwarded-host', 'x-forwarded-proto', 'x-forwarded-port', 'x-real-ip', 'forwarded', 'cf-connecting-ip', 'true-client-ip']

/** A device connected here itself: Jellyfin is told its own address, and so that it is at home. */
export function direct(req: IncomingMessage): void {
  for (const name of SAID) delete req.headers[name]
  req.headers['x-forwarded-for'] = (req.socket.remoteAddress ?? '').replace(/^::ffff:(?=\d+\.)/i, '')
  req.headers['x-forwarded-proto'] = 'https'
  const host = hostOf(req)
  if (host) req.headers['x-forwarded-host'] = host
}

const LOOK_MS = 60_000
const SOON_MS = 14 * 24 * 60 * 60_000

/**
 * The https server at home, with the certificate files as they are now: read again every minute, so
 * a renewed one is taken without a restart. Files that don't fit together (one written, the other
 * not yet) or aren't there leave the last good ones in place.
 */
export function listenAtHome(answer: RequestListener): Server | undefined {
  const { home } = config
  if (!home) return undefined
  if (home.problem) return void console.error(`at home: ${home.problem}. Films keep coming over the public address.`)
  if (!config.publicHosts.length && !config.publicUrl)
    console.error('at home: set PUBLIC_HOSTS (or ZONTV_PUBLIC_URL) to the name ZonTV is opened at: only pages from there may use the address at home')
  const { cert, key } = home
  if (!cert || !key) return void console.log(`at home: ${home.addresses.join(', ')}, with https done by the proxy in front`)

  const server = createServer({}, (req, res) => {
    direct(req)
    // Its own names only: also the public one, where the home network's DNS leads it here.
    if (!homeAddressOf(req) && !config.publicHosts.includes(nameOf(hostOf(req)))) {
      res.statusCode = 421
      return void res.end()
    }
    answer(req, res)
  })
  let now = ''
  let said = ''
  let warned = 0
  const say = (problem: string) => {
    if (problem !== said) console.error(`at home: ${problem}`)
    said = problem
  }
  const load = () => {
    let files: { cert: Buffer; key: Buffer }
    let until: number
    try {
      files = { cert: readFileSync(cert), key: readFileSync(key) }
      const one = new X509Certificate(files.cert)
      const missing = home.addresses.map((a) => new URL(a).hostname).filter((name) => !one.checkHost(name))
      if (missing.length) return say(`the certificate isn't for ${missing.join(', ')}`)
      until = Date.parse(one.validTo)
      const text = `${files.cert.toString('latin1')}${files.key.toString('latin1')}`
      if (text !== now) {
        createSecureContext(files)
        server.setSecureContext(files)
        console.log(`at home: ${now ? 'new certificate' : 'certificate'}, good until ${new Date(until).toISOString().slice(0, 10)}`)
        now = text
      }
      said = ''
    } catch (err) {
      return say(`the certificate can't be used (${(err as NodeJS.ErrnoException).code ?? (err as Error).message})`)
    }
    if (until - Date.now() < SOON_MS && Date.now() - warned > 24 * 60 * 60_000) {
      warned = Date.now()
      console.error(until < Date.now() ? 'at home: the certificate has run out; films come over the public address until it is renewed' : 'at home: the certificate runs out in less than two weeks, was it renewed?')
    }
  }
  load()
  setInterval(load, LOOK_MS).unref()
  // Taken already, or a port this user may not have: ZonTV itself goes on.
  server.on('error', (err: NodeJS.ErrnoException) => console.error(`at home: can't listen on ${home.host}:${home.port} (${err.code ?? err.message})`))
  server.listen(home.port, home.host, () => console.log(`at home: ${home.addresses.join(', ')}, listening on ${home.host}:${home.port}`))
  return server
}
