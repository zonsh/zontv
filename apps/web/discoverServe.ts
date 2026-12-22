import { readFile } from 'node:fs/promises'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { homedir } from 'node:os'
import { join } from 'node:path'
import type { Plugin } from 'vite'

/** How long a sign-in the server has confirmed is taken on trust. */
const TRUSTED_MS = 10 * 60_000

/**
 * /discover.json: the nightly discovery file (apps/discover), only to someone signed in to the
 * Jellyfin server; the file lists what the library holds. Their token is shown to the server
 * (Users/Me) once in a while; without a file the answer is 404 and the app shows Jellyfin's rows.
 */
export function discoverServe(jellyfin: string, file = process.env.ZONTV_DISCOVER_FILE ?? join(homedir(), '.local/share/zontv/discover.json')): Plugin {
  const trusted = new Map<string, number>()

  async function signedIn(req: IncomingMessage): Promise<boolean> {
    const auth = req.headers.authorization ?? req.headers['x-emby-authorization']
    const token = req.headers['x-emby-token']
    const key = String(auth ?? token ?? '')
    if (!key) return false
    if ((trusted.get(key) ?? 0) > Date.now()) return true
    try {
      const res = await fetch(new URL('/Users/Me', jellyfin), {
        headers: { ...(auth && { Authorization: String(auth) }), ...(token && { 'X-Emby-Token': String(token) }) },
        signal: AbortSignal.timeout(10_000),
      })
      if (!res.ok) return false
      trusted.set(key, Date.now() + TRUSTED_MS)
      return true
    } catch {
      return false
    }
  }

  const handle = async (req: IncomingMessage, res: ServerResponse, next: () => void) => {
    if (req.method !== 'GET' || req.url?.split('?')[0] !== '/discover.json') return next()
    res.setHeader('Cache-Control', 'private, no-store')
    if (!(await signedIn(req))) {
      res.statusCode = 401
      return res.end()
    }
    try {
      const body = await readFile(file)
      res.setHeader('Content-Type', 'application/json')
      res.end(body)
    } catch {
      res.statusCode = 404
      res.end()
    }
  }

  return {
    name: 'zontv-discover',
    configureServer: (server) => void server.middlewares.use((req, res, next) => void handle(req, res, next)),
    configurePreviewServer: (server) => void server.middlewares.use((req, res, next) => void handle(req, res, next)),
  }
}
