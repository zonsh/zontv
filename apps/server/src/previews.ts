import { createReadStream } from 'node:fs'
import { readFile, stat } from 'node:fs/promises'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { join } from 'node:path'
import { viewerOf, type Viewer } from './auth.ts'
import { config } from './config.ts'

/**
 * The preview clips (apps/previews): which titles have one (/zontv/previews), and a clip
 * (/zontv/preview/<item id>). A video element sends no header, so its address carries the
 * sign-in (api_key, as Jellyfin's own streams do); a clip goes only to a profile that may see
 * the title.
 */

let manifest: { clips: Record<string, string>; read: number } | undefined

async function clips(): Promise<Record<string, string>> {
  if (manifest && Date.now() - manifest.read < 60_000) return manifest.clips
  try {
    const file = JSON.parse(await readFile(join(config.previewsDir, 'previews.json'), 'utf8')) as { version: number; clips: Record<string, string> }
    manifest = { clips: file.version === 1 ? file.clips : {}, read: Date.now() }
  } catch {
    manifest = { clips: {}, read: Date.now() }
  }
  return manifest.clips
}

/** Whether this profile sees the title (a child's profile doesn't see every film): asked once a while. */
const allowed = new Map<string, number>()
export async function sees(who: Viewer, itemId: string): Promise<boolean> {
  const key = `${who.userId}:${itemId}`
  if ((allowed.get(key) ?? 0) > Date.now()) return true
  const res = await fetch(new URL(`/Items/${itemId}?userId=${who.userId}`, config.jellyfin), {
    headers: { Authorization: who.api.authorizationHeader },
    signal: AbortSignal.timeout(10_000),
  }).catch(() => undefined)
  if (!res?.ok) return false
  allowed.set(key, Date.now() + 30 * 60_000)
  return true
}

export async function servePreviewList(req: IncomingMessage, res: ServerResponse): Promise<void> {
  res.setHeader('Cache-Control', 'private, no-store')
  if (!(await viewerOf(req))) {
    res.statusCode = 401
    return void res.end()
  }
  res.setHeader('Content-Type', 'application/json')
  // Each clip's version (when its file was made): its address changes with a new clip, so a browser
  // that kept the old one a day asks for the new one at once.
  const all = await clips()
  const versions: Record<string, string> = {}
  await Promise.all(
    Object.entries(all).map(async ([id, name]) => {
      const made = (await stat(join(config.previewsDir, name)).catch(() => undefined))?.mtimeMs
      versions[id] = made ? Math.round(made).toString(36) : ''
    }),
  )
  res.end(JSON.stringify({ ids: Object.keys(all), versions }))
}

export async function servePreview(req: IncomingMessage, res: ServerResponse, itemId: string): Promise<void> {
  const who = await viewerOf(req)
  if (!who) {
    res.statusCode = 401
    return void res.end()
  }
  const name = (await clips())[itemId]
  if (!name || !/^[\w-]+\.mp4$/.test(name) || !(await sees(who, itemId))) {
    res.statusCode = 404
    return void res.end()
  }
  const path = join(config.previewsDir, name)
  const size = (await stat(path).catch(() => undefined))?.size
  if (!size) {
    res.statusCode = 404
    return void res.end()
  }
  res.setHeader('Content-Type', 'video/mp4')
  res.setHeader('Accept-Ranges', 'bytes')
  // Kept by the browser a day: the same clip on every visit, asked again after a new night's.
  res.setHeader('Cache-Control', 'private, max-age=86400')
  const range = String(req.headers.range ?? '').match(/^bytes=(\d*)-(\d*)$/)
  let start = 0
  let end = size - 1
  if (range && (range[1] || range[2])) {
    start = range[1] ? Number(range[1]) : size - Number(range[2])
    end = range[1] && range[2] ? Math.min(Number(range[2]), size - 1) : size - 1
    if (start > end || start >= size) {
      res.statusCode = 416
      res.setHeader('Content-Range', `bytes */${size}`)
      return void res.end()
    }
    res.statusCode = 206
    res.setHeader('Content-Range', `bytes ${start}-${end}/${size}`)
  }
  res.setHeader('Content-Length', end - start + 1)
  if (req.method === 'HEAD') return void res.end()
  createReadStream(path, { start, end }).pipe(res)
}
