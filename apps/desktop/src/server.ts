import { atHome, holds, originLabel, originOf, originText, readAddress, type Bad, type Origin } from '../../vega/src/address.ts'
import { pageIs } from '../../vega/src/check.ts'

/**
 * Whose server the app opens. How an address is read is apps/vega's (and by the same cases
 * apps/androidtv's); what is asked of it, and what is said when nothing is there, is apps/macos's.
 */
export { holds, originLabel, originOf, originText, type Origin }

export type Problem =
  | { is: 'address'; why: Bad }
  /** Plain http to a name on the internet: a password would travel in the open. */
  | { is: 'plainHttp'; host: string }
  | { is: 'offline' }
  | { is: 'unknownHost'; host: string }
  /** The name or address is there, but nothing answers on that port (or in time). */
  | { is: 'noAnswer'; host: string }
  | { is: 'certificate'; host: string }
  | { is: 'status'; code: number }
  | { is: 'jellyfin' }
  | { is: 'somethingElse' }

export type Found = { server: Origin } | { problem: Problem }

/** Where plain http is what a server speaks: at home, and in a tailnet, which encrypts by itself. */
const plainIsFine = (host: string) => atHome(host) || host.endsWith('.ts.net')

/**
 * The ZonTV server at what was typed, as it ends up after redirects (http to https). Of several
 * addresses tried, the first one's trouble is the one told, unless a later one got further.
 */
export async function findServer(typed: string, ask: typeof fetch, timeoutMs = 8000): Promise<Found> {
  const origins = readAddress(typed)
  if (typeof origins === 'string') return { problem: { is: 'address', why: origins } }
  let trouble: Problem | undefined
  for (const origin of origins) {
    const found = await askOne(origin, ask, timeoutMs)
    if ('server' in found) return found
    if (!trouble || (answered(found.problem) && !answered(trouble))) trouble = found.problem
  }
  return { problem: trouble! }
}

const answered = ({ is }: Problem) => is === 'status' || is === 'jellyfin' || is === 'somethingElse'

async function askOne(origin: Origin, ask: typeof fetch, timeoutMs: number): Promise<Found> {
  const { host } = origin
  if (origin.scheme === 'http' && !plainIsFine(host)) return { problem: { is: 'plainHttp', host } }
  try {
    const answer = await ask(`${originText(origin)}/`, { headers: { Accept: 'text/html' }, credentials: 'omit', cache: 'no-store', signal: AbortSignal.timeout(timeoutMs) })
    const at = originOf(answer.url) ?? origin
    const page = pageIs(await start(answer))
    if (page === 'zontv' && answer.ok) {
      // A redirect must not lead from https to http, nor to http on the internet.
      if (at.scheme === 'http' && (origin.scheme === 'https' || !plainIsFine(at.host))) return { problem: { is: 'plainHttp', host: at.host } }
      return { server: at }
    }
    if (page === 'jellyfin' || (answer.url && new URL(answer.url).pathname.startsWith('/web/'))) return { problem: { is: 'jellyfin' } }
    return { problem: answer.ok ? { is: 'somethingElse' } : { is: 'status', code: answer.status } }
  } catch (error) {
    return { problem: problemOf(error, host) }
  }
}

/** A page's first half megabyte: ZonTV says who it is in its head, and a film's address has no end. */
async function start(answer: Response): Promise<string> {
  const reader = answer.body?.getReader()
  if (!reader) return ''
  const text = new TextDecoder()
  let page = ''
  while (page.length < 512 * 1024) {
    const { done, value } = await reader.read()
    if (done) return page
    page += text.decode(value, { stream: true })
  }
  await reader.cancel()
  return page
}

/** What Chromium calls it when a page or a request fails (net::ERR_…), in the app's own terms. */
export function problemOf(error: unknown, host: string): Problem {
  const said = String(error instanceof Error ? error.message : error)
  if (/ERR_(INTERNET_DISCONNECTED|NETWORK_ACCESS_DENIED)/.test(said)) return { is: 'offline' }
  if (/ERR_(NAME_NOT_RESOLVED|NAME_RESOLUTION_FAILED|ICANN_NAME_COLLISION)/.test(said)) return { is: 'unknownHost', host }
  if (/ERR_(CERT_|SSL_PINNED|BAD_SSL_CLIENT)/.test(said)) return { is: 'certificate', host }
  return { is: 'noAnswer', host }
}
