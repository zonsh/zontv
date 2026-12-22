import type { IncomingMessage, ServerResponse } from 'node:http'
import { viewerOf } from './auth.ts'

/**
 * What a TV's Back key did, from the web app on it (src/tv/spatial.ts), into this server's log:
 * LG's browser can't be inspected without its developer mode, so this is how its Back is seen.
 * Signed-in viewers only; a line of at most a few hundred bytes, the fields it names only.
 */
const FIELDS = ['event', 'path', 'depth', 'skip', 'length', 'keyCode', 'key', 'stayed'] as const

export async function serveTvLog(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const who = await viewerOf(req)
  if (!who) {
    res.statusCode = 401
    return void res.end()
  }
  let body = ''
  for await (const chunk of req) {
    body += String(chunk)
    if (body.length > 2048) break
  }
  try {
    const sent = JSON.parse(body) as Record<string, unknown>
    const line = Object.fromEntries(FIELDS.filter((f) => f in sent).map((f) => [f, typeof sent[f] === 'string' ? String(sent[f]).slice(0, 120) : sent[f]]))
    console.log(`tvlog ${who.name}: ${JSON.stringify(line)}`)
  } catch {
    // Not one of ours: nothing to log.
  }
  res.statusCode = 204
  res.end()
}
