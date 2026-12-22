import type { IncomingMessage } from 'node:http'
import { BlockList, isIP } from 'node:net'
import { setting } from './settings.ts'

/** How many tries something gets in a while, by who tries. Kept in memory: a restart forgives. */
export class Tries {
  private readonly made = new Map<string, { count: number; until: number }>()
  private readonly most: number
  private readonly windowMs: number
  private readonly kept: number

  constructor(most: number, windowMs: number, kept = 20_000) {
    this.most = most
    this.windowMs = windowMs
    this.kept = kept
  }

  /** How long this one still waits; 0 where it may try. */
  waitMs(who: string): number {
    const m = this.made.get(who)
    return m && m.count >= this.most ? Math.max(0, m.until - Date.now()) : 0
  }

  /**
   * One try, counted before anyone knows how it ends: many sent at once would otherwise all be let
   * through before the first came back wrong.
   */
  count(who: string): void {
    const now = Date.now()
    const m = this.made.get(who)
    this.made.delete(who)
    this.made.set(who, m && m.until > now ? { count: m.count + 1, until: m.until } : { count: 1, until: now + this.windowMs })
    if (this.made.size > this.kept) this.prune(now)
  }

  /** The try was right (or never answered): it doesn't count. */
  takeBack(who: string): void {
    const m = this.made.get(who)
    if (m) m.count = Math.max(0, m.count - 1)
  }

  clear(who: string): void {
    this.made.delete(who)
  }

  private prune(now: number) {
    for (const [who, m] of this.made) if (m.until <= now) this.made.delete(who)
    // Still too many (made-up names): the oldest go.
    for (const who of this.made.keys()) {
      if (this.made.size <= this.kept) break
      this.made.delete(who)
    }
  }
}

/** The proxies whose word on where a request comes from is taken: this machine's, and those named. */
const proxies = new BlockList()
proxies.addSubnet('127.0.0.0', 8, 'ipv4')
proxies.addAddress('::1', 'ipv6')
for (const entry of (setting('ZONTV_TRUSTED_PROXIES') ?? '').split(',').map((s) => s.trim()).filter(Boolean)) {
  const [address = '', bits] = entry.split('/')
  const family = isIP(address) === 6 ? 'ipv6' : 'ipv4'
  try {
    if (!isIP(address)) throw new Error('not an address')
    if (bits) proxies.addSubnet(address, Number(bits), family)
    else proxies.addAddress(address, family)
  } catch {
    console.error(`settings: ZONTV_TRUSTED_PROXIES: ${entry} isn't an address or a range (172.18.0.0/16)`)
  }
}

const plain = (address: string) => address.trim().replace(/^::ffff:(?=\d+\.)/i, '')

/**
 * Whom to count tries for: the address the request comes from. Behind a proxy that is trusted, the
 * one it says it had it from (the last in the list: what comes before is only the sender's word).
 * An IPv6 network counts as one, as everyone has billions of addresses in theirs.
 */
export function addressOf(req: IncomingMessage): string {
  let address = plain(req.socket.remoteAddress ?? '')
  if (isIP(address) && proxies.check(address, isIP(address) === 6 ? 'ipv6' : 'ipv4')) {
    const said = plain(String(req.headers['x-forwarded-for'] ?? '').split(',').at(-1) ?? '')
    if (isIP(said)) address = said
  }
  return isIP(address) === 6 ? networkOf(address) : address
}

/** The first four groups (/64) of an IPv6 address. */
function networkOf(address: string): string {
  const [head = '', tail] = address.toLowerCase().split('%')[0]!.split('::')
  const front = head ? head.split(':') : []
  const back = tail ? tail.split(':') : []
  const groups = tail === undefined ? front : [...front, ...Array<string>(Math.max(0, 8 - front.length - back.length)).fill('0'), ...back]
  return `${groups.slice(0, 4).map((g) => g.replace(/^0+(?=.)/, '')).join(':')}::/64`
}
