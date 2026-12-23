import type { IncomingMessage, ServerResponse } from 'node:http'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { readHome } from './homeSettings.ts'

const read = (set: Record<string, string>) => readHome((name) => set[name])

describe('the settings for home', () => {
  it('is off unless set', () => expect(read({})).toBeUndefined())
  it('reads addresses, and listens where the first one points', () => {
    expect(read({ ZONTV_HOME_URL: 'https://home.example.com' })).toMatchObject({ addresses: ['https://home.example.com'], host: '0.0.0.0', port: 443 })
    expect(read({ ZONTV_HOME_URL: 'https://home.example.com:8443/, https://b.example.com' })).toMatchObject({ addresses: ['https://home.example.com:8443', 'https://b.example.com'], port: 8443 })
    expect(read({ ZONTV_HOME_URL: 'https://home.example.com', ZONTV_HOME_LISTEN: '127.0.0.1:3443' })).toMatchObject({ host: '127.0.0.1', port: 3443 })
    expect(read({ ZONTV_HOME_URL: 'https://home.example.com', ZONTV_HOME_LISTEN: '3443' })).toMatchObject({ host: '0.0.0.0', port: 3443 })
  })
  it('refuses plain http, a path, and half a certificate', () => {
    for (const set of [
      { ZONTV_HOME_URL: 'http://192.168.1.10:3019' },
      { ZONTV_HOME_URL: 'https://home.example.com/tv' },
      { ZONTV_HOME_URL: 'home' },
      { ZONTV_HOME_URL: 'https://home.example.com', ZONTV_HOME_CERT: '/a.pem' },
      { ZONTV_HOME_URL: 'https://home.example.com', ZONTV_HOME_LISTEN: 'here' },
    ] as Record<string, string>[]) {
      expect(read(set)?.problem).toBeTruthy()
      expect(read(set)?.addresses).toEqual([])
    }
  })
})

describe('the address at home', () => {
  let atHome: typeof import('./atHome.ts')
  beforeAll(async () => {
    vi.stubEnv('ZONTV_HOME_URL', 'https://home.example.com')
    vi.stubEnv('PUBLIC_HOSTS', 'tv.example.com')
    vi.resetModules()
    atHome = await import('./atHome.ts')
  })

  const ask = (method: string, url: string, headers: Record<string, string> = {}) => {
    const req = { method, url, headers: { host: 'home.example.com', ...headers }, socket: { remoteAddress: '::ffff:192.168.1.20' } } as unknown as IncomingMessage
    const set: Record<string, string> = {}
    let body = ''
    const res = { statusCode: 200, setHeader: (n: string, v: string) => void (set[n.toLowerCase()] = v), end: (t?: string) => void (body = t ?? '') } as unknown as ServerResponse
    let passed = false
    atHome.serveAtHome('https://home.example.com', req, res, () => (passed = true))
    return { passed, status: res.statusCode, set, body, req }
  }
  const PAGE = 'https://tv.example.com'

  it('hands out films and nothing else', () => {
    for (const [method, url] of [
      ['GET', '/jellyfin/Videos/0a1b/stream?static=true&ApiKey=x'],
      ['HEAD', '/jellyfin/Videos/0a1b/stream'],
      ['GET', '/jellyfin/videos/0a1b-22/hls1/main/0.ts?x=1'],
      ['GET', '/jellyfin/Videos/0a1b/0a1b/Subtitles/3/0/Stream.ass'],
      ['POST', '/jellyfin/Items/0a1b/PlaybackInfo?userId=1'],
      ['GET', `/zontv/preview/${'a'.repeat(32)}?api_key=x`],
    ] as const)
      expect(ask(method, url, { origin: PAGE }).passed, url).toBe(true)
    for (const [method, url] of [
      ['GET', '/index.html'],
      ['GET', '/jellyfin/Users/Me'],
      ['POST', '/jellyfin/Users/AuthenticateByName'],
      ['DELETE', '/jellyfin/Videos/ActiveEncodings'],
      ['POST', '/jellyfin/Videos/MergeVersions'],
      ['GET', '/jellyfin/Videos/0a1b/../../Users/Me'],
      ['GET', '/jellyfin/Videos/0a1b/..%2f..%2fUsers/Me'],
      ['GET', '/jellyfin/Videos/0a1b/%2e%2e/%2e%2e/Users'],
      ['GET', '/x/../jellyfin/Videos/0a1b/stream'],
      ['GET', '/zontv/at-home'],
      ['GET', '/zontv/account/profiles'],
    ] as const) {
      const got = ask(method, url, { origin: PAGE })
      expect(got.passed, url).toBe(false)
      expect(got.status, url).toBe(404)
    }
  })

  it('answers only pages of the public address, and says so', () => {
    const film = '/jellyfin/Videos/0a1b/stream'
    expect(ask('GET', film, { origin: PAGE }).set['access-control-allow-origin']).toBe(PAGE)
    expect(ask('GET', film, { origin: PAGE }).req.headers.origin).toBeUndefined()
    for (const origin of ['https://evil.example', 'http://tv.example.com', 'null', 'https://tv.example.com.evil.example']) {
      expect(ask('GET', film, { origin })).toMatchObject({ passed: false, status: 403 })
    }
    // A video element says no origin.
    expect(ask('GET', film).passed).toBe(true)
    expect(ask('OPTIONS', film, { origin: PAGE, 'access-control-request-private-network': 'true' })).toMatchObject({
      status: 204,
      set: { 'access-control-allow-private-network': 'true', 'access-control-allow-headers': 'Authorization, Content-Type, Range' },
    })
  })

  it('proves itself to whoever asks, for this address and question only', () => {
    const nonce = 'b'.repeat(32)
    const proof = (JSON.parse(ask('GET', `/zontv/at-home/check?nonce=${nonce}`).body) as { proof: string }).proof
    const other = (JSON.parse(ask('GET', `/zontv/at-home/check?nonce=${'c'.repeat(32)}`).body) as { proof: string }).proof
    expect(proof).toMatch(/^[0-9a-f]{64}$/)
    expect(other).not.toBe(proof)
    expect(atHome.proofOf('k', 'https://a', nonce)).not.toBe(atHome.proofOf('k', 'https://b', nonce))
    expect(ask('GET', '/zontv/at-home/check?nonce=1').status).toBe(400)
  })

  it('goes by where a device really is, not by what it says', () => {
    const { req } = ask('GET', '/')
    req.headers['x-forwarded-for'] = '8.8.8.8'
    req.headers['cf-connecting-ip'] = '8.8.8.8'
    atHome.direct(req)
    expect(req.headers).toMatchObject({ 'x-forwarded-for': '192.168.1.20', 'x-forwarded-proto': 'https' })
    expect(req.headers['cf-connecting-ip']).toBeUndefined()
  })
})
