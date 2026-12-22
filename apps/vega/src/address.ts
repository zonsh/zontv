/** A server's address as the app keeps it: scheme, name and port only. ZonTV is served from its root. */
export interface Origin {
  scheme: 'http' | 'https'
  host: string
  port: number
}

/**
 * The rules here are apps/androidtv's (ServerAddress.kt), and both apps' tests read the same cases
 * (its addresses.txt). Written without `URL`: React Native's own is a part of one.
 */
const standardPort = (scheme: Origin['scheme']) => (scheme === 'https' ? 443 : 80)

/** Without the port where it is the scheme's own: how a browser writes an origin. */
export const originText = ({ scheme, host, port }: Origin) => `${scheme}://${host}${port === standardPort(scheme) ? '' : `:${port}`}`

/** For people: the scheme only where it isn't the safe one. */
export const originLabel = (origin: Origin) => originText(origin).replace(/^https:\/\//, '')

/** The origin of an address the page or a server gave; nothing where it isn't on the web, or has a login in it. */
export function originOf(url: string): Origin | undefined {
  const at = /^(https?):\/\/(\[[0-9a-f:.]+\]|[^/?#\\:@\s[\]]+)(?::(\d+))?(?=[/?#]|$)/i.exec(url)
  if (!at) return undefined
  const scheme = at[1]!.toLowerCase() as Origin['scheme']
  return { scheme, host: at[2]!.toLowerCase(), port: at[3] ? Number(at[3]) : standardPort(scheme) }
}

/** Whether an address the page wants to open is on this server. */
export function holds(origin: Origin, url: string): boolean {
  const other = originOf(url)
  return !!other && originText(other) === originText(origin)
}

/**
 * ZonTV as this app opens it, `at` a page of it: the TV layout (`tv`), and which app shows it (`app`,
 * apps/web/src/tv/detect.ts). Both are kept by the page for its session only, so a page opened in a
 * new web view is told again.
 */
export function startAddress(origin: Origin, at?: string): string {
  const rest = at && holds(origin, at) ? at.slice(at.indexOf('/', at.indexOf('://') + 3)) : '/'
  const [path = '/', query = ''] = (rest.startsWith('/') ? rest : '/').split('#')[0]!.split('?')
  const asked = query.split('&').filter((part) => part && !['tv', 'app'].includes(part.split('=')[0]!))
  return `${originText(origin)}${path}?${[...asked, 'tv=1', 'app=vega'].join('&')}`
}

/** What is wrong with an address typed. */
export type Bad = 'EMPTY' | 'SCHEME' | 'LOGIN' | 'PORT' | 'HOST'

/**
 * Reads an address typed with a remote: spaces, capitals, a pasted page's path and a missing scheme
 * are all fine. Without a scheme, one at home is asked over http first (servers there rarely have a
 * certificate), any other over https alone: a sign-in must not cross the internet in the open because
 * https happened to fail. Whoever wants that types http:// themselves.
 */
export function readAddress(input: string): Origin[] | Bad {
  let rest = input.replace(/\s/g, '')
  if (!rest) return 'EMPTY'
  // Slashes forgotten after http: are fine; any other word needs them, as "nas:3019" is a name and its port.
  const typed = /^(https?):\/*|^[a-z][a-z0-9+.-]*:\/\//i.exec(rest)
  if (typed && !typed[1]) return 'SCHEME'
  const scheme = typed?.[1]!.toLowerCase() as Origin['scheme'] | undefined
  if (typed) rest = rest.slice(typed[0].length)

  rest = rest.split(/[/?#\\]/)[0]!
  if (rest.includes('@')) return 'LOGIN'
  const parts = /^(\[[0-9a-f:.]+\]|[^:[\]]*)(?::(.*))?$/i.exec(rest)
  if (!parts) return 'HOST'
  const port = parts[2] === undefined ? undefined : /^\d{1,5}$/.test(parts[2]) ? Number(parts[2]) : 0
  if (port !== undefined && (port < 1 || port > 65535)) return 'PORT'
  const host = readHost(parts[1]!)
  if (!host) return 'HOST'

  const schemes: Origin['scheme'][] = scheme ? [scheme] : !atHome(host) ? ['https'] : port === 443 ? ['https', 'http'] : ['http', 'https']
  return schemes.map((s) => ({ scheme: s, host, port: port ?? standardPort(s) }))
}

function readHost(typed: string): string | undefined {
  if (typed.startsWith('[')) return isIpv6(typed.slice(1, -1)) ? typed.toLowerCase() : undefined
  const host = typed.replace(/\.+$/, '').toLowerCase().split('.').map(asciiLabel).join('.')
  if (!host || host.length > 253) return undefined
  // Digits and dots only: an IP address with all of its four numbers.
  if (/^[\d.]+$/.test(host)) return ipv4(host) ? host : undefined
  return host.split('.').every((label) => /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/.test(label)) ? host : undefined
}

function ipv4(host: string): number[] | undefined {
  const parts = host.split('.')
  return parts.length === 4 && parts.every((p) => /^\d{1,3}$/.test(p) && Number(p) <= 255) ? parts.map(Number) : undefined
}

function isIpv6(text: string): boolean {
  const halves = text.split('::')
  if (halves.length > 2) return false
  const groups = halves.flatMap((half) => (half ? half.split(':') : []))
  // An IPv4 address may stand for the last two groups.
  const last = groups.at(-1)
  const count = groups.length + (last?.includes('.') ? 1 : 0)
  const fine = groups.every((g, i) => /^[0-9a-f]{1,4}$/i.test(g) || (i === groups.length - 1 && !!ipv4(g)))
  return fine && (halves.length === 2 ? count < 8 : count === 8)
}

const HOME_ENDINGS = ['local', 'lan', 'home', 'internal', 'intranet', 'localdomain', 'home.arpa', 'fritz.box']

/** Whether a name or number is one of a home or private network (a VPN's 100.64.0.0/10 too). */
export function atHome(host: string): boolean {
  if (host.startsWith('[')) return /^\[(::1\]|f[cd]|fe[89ab])/.test(host)
  const ip = ipv4(host)
  if (ip) {
    const [a = 0, b = 0] = ip
    return a === 10 || a === 127 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 169 && b === 254) || (a === 100 && b >= 64 && b <= 127)
  }
  return !host.includes('.') || HOME_ENDINGS.some((end) => host.endsWith(`.${end}`))
}

/** A label with letters beyond a to z as the name servers know it (Punycode, RFC 3492): "müller" is "xn--mller-kva". */
function asciiLabel(label: string): string {
  const points = [...label.normalize('NFC')].map((c) => c.codePointAt(0)!)
  if (points.every((p) => p < 128)) return label
  const out = points.filter((p) => p < 128).map((p) => String.fromCodePoint(p))
  const basic = out.length
  if (basic) out.push('-')
  const digit = (d: number) => String.fromCharCode(d < 26 ? d + 97 : d + 22)
  let n = 128
  let delta = 0
  let bias = 72
  let done = basic
  while (done < points.length) {
    const next = Math.min(...points.filter((p) => p >= n))
    delta += (next - n) * (done + 1)
    n = next
    for (const p of points) {
      if (p < n) delta++
      if (p !== n) continue
      let q = delta
      for (let k = 36; ; k += 36) {
        const t = k <= bias ? 1 : k >= bias + 26 ? 26 : k - bias
        if (q < t) break
        out.push(digit(t + ((q - t) % (36 - t))))
        q = Math.floor((q - t) / (36 - t))
      }
      out.push(digit(q))
      let d = Math.floor(delta / (done === basic ? 700 : 2))
      d += Math.floor(d / (done + 1))
      let k = 0
      for (; d > 455; k += 36) d = Math.floor(d / 35)
      bias = k + Math.floor((36 * d) / (d + 38))
      delta = 0
      done++
    }
    delta++
    n++
  }
  return `xn--${out.join('')}`
}
