import { createReadStream } from 'node:fs'
import { stat } from 'node:fs/promises'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { extname, join, normalize, sep } from 'node:path'

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.wasm': 'application/wasm',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml',
}

async function fileAt(path: string) {
  try {
    const s = await stat(path)
    return s.isFile() ? s : undefined
  } catch {
    return undefined
  }
}

/**
 * The built app: hashed assets kept a year, sent as the brotli or gzip copy the release made
 * where the browser takes one; any other path the app's own (index.html, always asked again).
 */
export function serveStatic(root: string) {
  const base = normalize(root + sep)
  return async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    const url = decodeURIComponent((req.url ?? '/').split('?')[0]!)
    const wanted = normalize(join(base, url))
    const inside = wanted.startsWith(base)
    const found = inside && url !== '/' ? await fileAt(wanted) : undefined
    const path = found ? wanted : join(base, 'index.html')
    const type = TYPES[extname(path)] ?? 'application/octet-stream'
    const hashed = url.startsWith('/assets/')

    // An asset that isn't there (an old page asking for a file two releases gone): a 404, not the app.
    if (!found && (hashed || extname(url))) {
      res.statusCode = 404
      return void res.end()
    }

    let send = path
    if (hashed) {
      const accepts = String(req.headers['accept-encoding'] ?? '')
      for (const [encoding, suffix] of [['br', '.br'], ['gzip', '.gz']] as const) {
        if (accepts.includes(encoding) && (await fileAt(path + suffix))) {
          send = path + suffix
          res.setHeader('Content-Encoding', encoding)
          break
        }
      }
      res.setHeader('Vary', 'Accept-Encoding')
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable')
    } else {
      res.setHeader('Cache-Control', 'no-cache')
    }
    const s = await fileAt(send)
    if (!s) {
      res.statusCode = 404
      return void res.end()
    }
    res.setHeader('Content-Type', type)
    res.setHeader('Content-Length', s.size)
    if (req.method === 'HEAD') return void res.end()
    createReadStream(send).pipe(res)
  }
}
