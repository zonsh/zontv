import type { IncomingMessage } from 'node:http'
import { afterEach, describe, expect, it, vi } from 'vitest'

process.env.ZONTV_TRUSTED_PROXIES = '172.18.0.0/16, nonsense, 10.0.0.9'
const { addressOf, Tries } = await import('./guessing.ts')

const from = (remoteAddress: string, headers: Record<string, string> = {}) => addressOf({ socket: { remoteAddress }, headers } as unknown as IncomingMessage)

describe('Tries', () => {
  afterEach(() => vi.useRealTimers())

  it('lets so many through, then waits until the window is over', () => {
    vi.useFakeTimers()
    const tries = new Tries(3, 1000)
    for (let i = 0; i < 3; i++) {
      expect(tries.waitMs('a')).toBe(0)
      tries.count('a')
    }
    expect(tries.waitMs('a')).toBe(1000)
    expect(tries.waitMs('b')).toBe(0)
    vi.advanceTimersByTime(1001)
    expect(tries.waitMs('a')).toBe(0)
    tries.count('a')
    expect(tries.waitMs('a')).toBe(0)
  })

  it('forgives what was right', () => {
    const tries = new Tries(1, 1000)
    tries.count('a')
    tries.takeBack('a')
    expect(tries.waitMs('a')).toBe(0)
  })

  it('keeps no more than it says, however many names are made up', () => {
    const tries = new Tries(1, 60_000, 100)
    for (let i = 0; i < 1000; i++) tries.count(`made up ${i}`)
    expect(tries.waitMs('made up 0')).toBe(0)
    expect(tries.waitMs('made up 999')).toBeGreaterThan(0)
  })
})

describe('addressOf', () => {
  it('takes a header only from a proxy it trusts', () => {
    expect(from('192.168.1.5', { 'x-forwarded-for': '1.2.3.4' })).toBe('192.168.1.5')
    expect(from('127.0.0.1', { 'x-forwarded-for': '1.2.3.4' })).toBe('1.2.3.4')
    expect(from('::ffff:172.18.0.3', { 'x-forwarded-for': '1.2.3.4' })).toBe('1.2.3.4')
    expect(from('10.0.0.9', { 'x-forwarded-for': '1.2.3.4' })).toBe('1.2.3.4')
  })

  it('takes the last address, which the proxy added itself; what the sender wrote before it is not believed', () => {
    expect(from('127.0.0.1', { 'x-forwarded-for': '9.9.9.9, 1.2.3.4' })).toBe('1.2.3.4')
    expect(from('127.0.0.1', { 'x-forwarded-for': '9.9.9.9, nonsense' })).toBe('127.0.0.1')
    expect(from('127.0.0.1', { 'cf-connecting-ip': '9.9.9.9' })).toBe('127.0.0.1')
  })

  it('takes an IPv6 network as one', () => {
    expect(from('2001:db8:1:2:aaaa::1')).toBe(from('2001:db8:1:2:bbbb::2'))
    expect(from('2001:db8:1:2::1')).not.toBe(from('2001:db8:1:3::1'))
    expect(from('2001:db8::1')).toBe(from('2001:0db8:0:0::2'))
  })
})
