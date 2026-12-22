import { createHash } from 'node:crypto'
import { createReadStream, mkdirSync } from 'node:fs'
import { readdir, rename, stat, unlink, utimes, writeFile } from 'node:fs/promises'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { join } from 'node:path'
import { itemsById } from './catalog.ts'
import { config } from './config.ts'

/*
 * The titles' pictures (ZONTV_PICTURES=on), at the address the apps have always asked Jellyfin
 * for them (/jellyfin/Items/<id>/Images/<kind>?tag=…&maxWidth=…): answered here from ZonTV's own
 * copies, kept from the first time each is asked of Jellyfin. So a page seen before needs no
 * Jellyfin for its pictures. Making the sizes here as well, from the original with ffmpeg, was
 * tried and took three to four times as long the first time (docs/independence.md).
 *
 * Only what the catalogue knows, in the version it knows (the tag), and in the sizes the apps ask
 * for: Jellyfin gives its pictures to anyone who asks, and made-up addresses would otherwise fill
 * the disk. Anything else goes on to Jellyfin as before.
 */

const ADDRESS = /^\/Items\/([0-9a-f]{32})\/Images\/(Primary|Thumb|Backdrop|Logo)(?:\/(\d{1,2}))?$/i
/** The apps ask in steps of 160 (core's imageWidth), and for a few of their own. */
const OTHER_WIDTHS = new Set([400, 720])
const WIDEST = 3840
const TYPE = 'image/webp'
const MB = 1024 * 1024

export interface Picture {
  item: string
  kind: 'Primary' | 'Thumb' | 'Backdrop' | 'Logo'
  index: number
  tag: string
  width: number
  quality: number
}

/** The picture an address asks for, if it is one of those kept here. */
export function pictureAt(url: string): Picture | undefined {
  const [path = '', query] = url.split('?')
  const m = ADDRESS.exec(path)
  if (!m) return undefined
  const q = new Map<string, string>()
  for (const [name, value] of new URLSearchParams(query)) q.set(name.toLowerCase(), value)
  // Anything asked beyond this (a blur, a fill) is Jellyfin's to do.
  for (const name of q.keys()) if (!['maxwidth', 'tag', 'quality', 'format', 'imageindex'].includes(name)) return undefined
  const number = (name: string, otherwise: number) => (q.has(name) ? (/^\d{1,4}$/.test(q.get(name)!) ? Number(q.get(name)) : Number.NaN) : otherwise)
  const width = number('maxwidth', Number.NaN)
  const quality = number('quality', 90)
  const index = m[3] ? Number(m[3]) : number('imageindex', 0)
  const tag = q.get('tag') ?? ''
  if (q.get('format')?.toLowerCase() !== 'webp' || !/^[0-9a-f]{32}$/i.test(tag) || quality !== 85 || Number.isNaN(index)) return undefined
  if (!(width > 0 && width <= WIDEST && (width % 160 === 0 || OTHER_WIDTHS.has(width)))) return undefined
  const kind = (m[2]![0]!.toUpperCase() + m[2]!.slice(1).toLowerCase()) as Picture['kind']
  return { item: m[1]!.toLowerCase(), kind, index, tag: tag.toLowerCase(), width, quality }
}

/** Whether the catalogue has this very picture. */
function known(p: Picture): boolean {
  const item = itemsById([p.item]).get(p.item)
  const tag = p.kind === 'Backdrop' ? item?.BackdropImageTags?.[p.index] : p.index === 0 ? item?.ImageTags?.[p.kind] : undefined
  return tag?.toLowerCase() === p.tag
}

const fileOf = (p: Picture) => {
  const name = createHash('sha256').update([p.item, p.kind, p.index, p.tag, p.width, p.quality].join('/')).digest('hex')
  return join(config.picturesDir, name.slice(0, 2), `${name}.webp`)
}

/* ── Fetching one ───────────────────────────────────────────────────────────────────────────── */

/** So many are asked of Jellyfin at once: a home page has fifty, and it makes each. */
const ATONCE = 6
let busy = 0
const queue: (() => void)[] = []
async function inTurn<T>(work: () => Promise<T>): Promise<T> {
  if (busy >= ATONCE) await new Promise<void>((go) => queue.push(go))
  else busy++
  try {
    return await work()
  } finally {
    // The place goes on to the next in line, if there is one.
    const next = queue.shift()
    if (next) next()
    else busy--
  }
}

const isWebp = (b: Buffer) => b.length > 12 && b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP'

/** The picture as Jellyfin makes it at this size. */
async function fromJellyfin(p: Picture): Promise<Buffer | undefined> {
  const res = await fetch(new URL(`/Items/${p.item}/Images/${p.kind}/${p.index}?tag=${p.tag}&maxWidth=${p.width}&quality=${p.quality}&format=Webp`, config.jellyfin), {
    signal: AbortSignal.timeout(20_000),
  })
  if (!res.ok || Number(res.headers.get('content-length') ?? 0) > 32 * MB) return undefined
  const picture = Buffer.from(await res.arrayBuffer())
  return isWebp(picture) ? picture : undefined
}

const fetching = new Map<string, Promise<boolean>>()

/** Fetched and kept; false where it can't be (Jellyfin then says why itself). Several asking at once wait for one. */
function fetchOne(p: Picture, file: string): Promise<boolean> {
  const under = fetching.get(file)
  if (under) return under
  const run = inTurn(async () => {
    const made = await fromJellyfin(p)
    if (!made) return false
    mkdirSync(join(file, '..'), { recursive: true })
    // Whole or not at all: another request may read it the moment it has its name.
    await writeFile(`${file}.${process.pid}.tmp`, made)
    await rename(`${file}.${process.pid}.tmp`, file)
    held += made.length
    if (held > config.picturesMb * MB) void tidy()
    return true
  })
    .catch((err: Error) => {
      console.error('pictures:', err.message)
      return false
    })
    .finally(() => fetching.delete(file))
  fetching.set(file, run)
  return run
}

/* ── Keeping them ─────────────────────────────────────────────────────────────────────────── */

let held = 0
let tidying = false

/** No more than ZONTV_PICTURES_MB: what was looked at longest ago goes first, down to nine tenths. */
export async function tidy(): Promise<void> {
  if (tidying) return
  tidying = true
  try {
    const files: { path: string; size: number; seen: number }[] = []
    for (const entry of await readdir(config.picturesDir, { recursive: true, withFileTypes: true }).catch(() => [])) {
      if (!entry.isFile()) continue
      const path = join(entry.parentPath, entry.name)
      const s = await stat(path).catch(() => undefined)
      if (!s) continue
      if (entry.name.endsWith('.webp')) files.push({ path, size: s.size, seen: s.mtimeMs })
      // Left from a server that stopped in the middle of one.
      else if (entry.name.endsWith('.tmp') && Date.now() - s.mtimeMs > 60 * 60_000) await unlink(path).catch(() => undefined)
    }
    held = files.reduce((sum, f) => sum + f.size, 0)
    const most = config.picturesMb * MB
    if (held <= most) return
    for (const f of files.sort((a, b) => a.seen - b.seen)) {
      if (held <= most * 0.9) break
      await unlink(f.path).catch(() => undefined)
      held -= f.size
    }
  } finally {
    tidying = false
  }
}

const DAY_MS = 24 * 60 * 60_000

/** A title's picture, answered here; false where the request goes on to Jellyfin. */
export async function servePicture(req: IncomingMessage, res: ServerResponse): Promise<boolean> {
  if (!config.pictures || (req.method !== 'GET' && req.method !== 'HEAD')) return false
  const p = pictureAt(req.url ?? '')
  if (!p || !known(p)) return false
  const file = fileOf(p)
  let s = await stat(file).catch(() => undefined)
  if (!s) {
    if (!(await fetchOne(p, file))) return false
    s = await stat(file).catch(() => undefined)
    if (!s) return false
  } else if (Date.now() - s.mtimeMs > DAY_MS) void utimes(file, new Date(), new Date()).catch(() => undefined)
  // The tag is the version: what is at this address never changes.
  const etag = `"${p.tag}-${p.width}"`
  res.setHeader('ETag', etag)
  res.setHeader('Cache-Control', 'public, max-age=31536000, immutable')
  if (req.headers['if-none-match'] === etag) {
    res.statusCode = 304
    return (res.end(), true)
  }
  res.setHeader('Content-Type', TYPE)
  res.setHeader('Content-Length', s.size)
  if (req.method === 'HEAD') return (res.end(), true)
  createReadStream(file)
    .on('error', () => res.destroy())
    .pipe(res)
  return true
}

/** At start: what is there is counted, and what is too much goes. */
export function keepPictures(): void {
  if (config.pictures) void tidy().catch((err: Error) => console.error('pictures:', err.message))
}
