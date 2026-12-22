import { readFile } from 'node:fs/promises'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { viewerOf } from './auth.ts'
import { config } from './config.ts'

/**
 * /discover.json: the nightly discovery file (apps/discover), only to someone signed in; the
 * file lists what the library holds. Without a file: 404, and the app shows Jellyfin's rows.
 */
export async function serveDiscover(req: IncomingMessage, res: ServerResponse): Promise<void> {
  res.setHeader('Cache-Control', 'private, no-store')
  if (!(await viewerOf(req))) {
    res.statusCode = 401
    return void res.end()
  }
  try {
    const body = await readFile(config.discoverFile)
    res.setHeader('Content-Type', 'application/json')
    res.end(body)
  } catch {
    res.statusCode = 404
    res.end()
  }
}
