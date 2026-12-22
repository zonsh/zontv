import type { IncomingMessage, ServerResponse } from 'node:http'
import { posix } from 'node:path'
import { Transform, type TransformCallback } from 'node:stream'
import { createGzip } from 'node:zlib'
import { isProfileKey, profileOf } from './accounts.ts'

/*
 * What an app on ZonTV's accounts asks Jellyfin, on its way there and back: its profile key is
 * swapped for the profile's Jellyfin key, and in whatever comes back that repeats the Jellyfin key
 * (a stream's address, a playlist) the other way round. So the app never sees a Jellyfin key.
 */

export interface Swap {
  /** The profile key the app sent. */
  key: string
  /** The Jellyfin key it stands for. */
  jellyfin: string
}

const swaps = new WeakMap<IncomingMessage, Swap>()

/** A path as Jellyfin's router reads it: decoded, `..` followed, no doubled or trailing slashes. For deciding, not for sending. */
export function plainPath(url: string | undefined): string {
  const path = (url ?? '/').split('?')[0] ?? '/'
  let decoded = path
  try {
    decoded = decodeURIComponent(path)
  } catch {
    // As it stands.
  }
  return posix.normalize(decoded).replace(/(.)\/$/, '$1')
}

/**
 * A request carrying a profile key, changed to carry that profile's Jellyfin key instead: in its
 * Authorization header, X-Emby-Token, or the address (`api_key`, `ApiKey`, as streams carry it).
 * False where the profile key opens nothing (the request is refused); undefined where there was none.
 */
export async function swapForJellyfin(req: IncomingMessage): Promise<Swap | false | undefined> {
  const [path = '/', query] = (req.url ?? '/').split(/\?(.*)/s)
  const params = new URLSearchParams(query)
  const headers = ['authorization', 'x-emby-authorization'] as const
  const inHeader = (name: (typeof headers)[number]) => /Token="([^"]+)"/.exec(String(req.headers[name] ?? ''))?.[1]
  const embyToken = req.headers['x-emby-token'] ? String(req.headers['x-emby-token']) : undefined
  // Jellyfin takes either spelling, in any case.
  const named = [...params.keys()].filter((name) => /^api_?key$/i.test(name))
  const found = [...headers.map(inHeader), embyToken, ...named.map((name) => params.get(name) ?? undefined)].filter(isProfileKey)
  const [key] = found
  if (!key) return undefined
  // Two profiles in one request: nobody's app does that.
  if (found.some((other) => other !== key)) return false
  const profile = await profileOf(key)
  if (!profile) return false
  for (const name of headers) if (req.headers[name]) req.headers[name] = String(req.headers[name]).replaceAll(key, profile.jellyfin)
  if (embyToken === key) req.headers['x-emby-token'] = profile.jellyfin
  if (named.some((name) => params.get(name) === key)) {
    for (const name of named) if (params.get(name) === key) params.set(name, profile.jellyfin)
    req.url = `${path}?${params}`
  }
  const swap = { key, jellyfin: profile.jellyfin }
  swaps.set(req, swap)
  return swap
}

/** Replaces one text by another in what passes through, also where it falls across two pieces. */
export class Replace extends Transform {
  private held = ''
  private readonly from: string
  private readonly to: string

  constructor(from: string, to: string) {
    super()
    this.from = from
    this.to = to
  }

  // latin1 keeps every byte as it is, whatever the text is in; both keys are plain ASCII.
  override _transform(chunk: Buffer, _: BufferEncoding, done: TransformCallback) {
    const text = (this.held + chunk.toString('latin1')).replaceAll(this.from, this.to)
    // Only an end that could be the start of the key is held back.
    let keep = Math.min(this.from.length - 1, text.length)
    while (keep && !this.from.startsWith(text.slice(-keep))) keep--
    this.held = keep ? text.slice(-keep) : ''
    done(null, Buffer.from(keep ? text.slice(0, -keep) : text, 'latin1'))
  }

  override _flush(done: TransformCallback) {
    done(null, Buffer.from(this.held, 'latin1'))
  }
}

const TEXT = /json|mpegurl|xml|^text\/|javascript|urlencoded/i
/** What only concerns the connection to Jellyfin, not the one to the app. */
const HOP = new Set(['connection', 'keep-alive', 'transfer-encoding', 'upgrade', 'proxy-authenticate', 'trailer'])

/** The request goes to Jellyfin without asking for a packed answer, which couldn't be read here. */
export function unpacked(req: IncomingMessage): string {
  const accepts = String(req.headers['accept-encoding'] ?? '')
  delete req.headers['accept-encoding']
  return accepts
}

/** Jellyfin's answer to a swapped request, passed on; false where the request wasn't one. */
export function answerSwapped(answer: IncomingMessage, req: IncomingMessage, res: ServerResponse, accepts: string): boolean {
  const swap = swaps.get(req)
  if (!swap) return false
  const back = (value: string) => value.replaceAll(swap.jellyfin, swap.key)
  const type = String(answer.headers['content-type'] ?? '')
  const text = !type || TEXT.test(type)
  if (text && answer.headers['content-encoding']) {
    // Packed all the same: not passed on unread.
    answer.resume()
    res.statusCode = 502
    res.end()
    return true
  }
  res.statusCode = answer.statusCode ?? 502
  for (const [name, value] of Object.entries(answer.headers)) {
    if (value === undefined || HOP.has(name) || (text && name === 'content-length')) continue
    res.setHeader(name, Array.isArray(value) ? value.map(back) : back(value))
  }
  const gone = () => res.destroy()
  answer.on('error', gone)
  answer.on('aborted', gone)
  const empty = req.method === 'HEAD' || res.statusCode === 204 || res.statusCode === 304
  if (!text || empty) return (answer.pipe(res), true)
  const read = answer.pipe(new Replace(swap.jellyfin, swap.key))
  // Packed here instead, for the way to the app.
  if (/json/i.test(type) && /\bgzip\b/.test(accepts)) {
    res.setHeader('Content-Encoding', 'gzip')
    res.appendHeader('Vary', 'Accept-Encoding')
    read.pipe(createGzip({ level: 5 })).pipe(res)
  } else read.pipe(res)
  return true
}

/**
 * What a profile key can't ask for: Jellyfin's API keys, which open everything and don't end with
 * the device they were read on. They are managed in Jellyfin's own dashboard.
 */
export const withheld = (path: string) => /^\/Auth\/Keys(\/|$)/i.test(path)

/** The title whose film, sound, subtitles or stills a path asks for. */
export function filmIn(path: string): string | undefined {
  const id = /^\/(?:Videos|Audio)\/([0-9a-f-]{32,36})(?:\/|$)/i.exec(path)?.[1]
  return id?.replaceAll('-', '').toLowerCase()
}
