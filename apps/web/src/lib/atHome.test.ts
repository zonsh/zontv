import { beforeEach, describe, expect, it, vi } from 'vitest'

/* Which way a film takes: over the home network only to the machine that proves to be the server. */

const PAGE = 'https://tv.test'
const HOME = 'https://home.test'
const KEY = 'the key told at the public address'

/** The proof as the server makes it (apps/server, atHome.ts). */
async function proofOf(key: string, address: string, nonce: string | null) {
  const text = new TextEncoder()
  const secret = await crypto.subtle.importKey('raw', text.encode(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  return [...new Uint8Array(await crypto.subtle.sign('HMAC', secret, text.encode(`${address} ${nonce}`)))].map((b) => b.toString(16).padStart(2, '0')).join('')
}

let told: { addresses: string[]; key: string } | undefined
/** The key the machine at home has; undefined: nobody answers there. */
let there: string | undefined
let permission: string | undefined
let asked: { url: string; headers?: unknown }[]

vi.mock('../tv/detect', () => ({ boxApp: false }))
vi.mock('./accounts', () => ({ isOwnServer: () => true }))
vi.mock('./session', () => ({
  getApi: () => ({ basePath: `${PAGE}/jellyfin`, accessToken: 'token', authorizationHeader: 'Token="token"' }),
  clientFor: (basePath: string, accessToken: string) => ({ basePath, accessToken }),
  useSession: { getState: () => ({ session: { serverUrl: `${PAGE}/jellyfin` } }) },
}))

async function open() {
  vi.resetModules()
  return import('./atHome')
}

beforeEach(() => {
  told = { addresses: [HOME], key: KEY }
  there = KEY
  permission = undefined
  asked = []
  vi.stubGlobal('window', { isSecureContext: true })
  vi.stubGlobal('location', new URL(`${PAGE}/`))
  vi.stubGlobal('navigator', { permissions: { query: async () => (permission ? { state: permission } : Promise.reject(new TypeError('unknown'))) } })
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    asked.push({ url, headers: init.headers })
    if (url === '/zontv/at-home') return told ? Response.json(told) : new Response(null, { status: 204 })
    if (there === undefined) throw new TypeError('Failed to fetch')
    const nonce = new URL(url).searchParams.get('nonce')
    return Response.json({ app: 'zontv', proof: await proofOf(there, HOME, nonce) })
  })
})

const FILM = `${PAGE}/jellyfin/Videos/a1/stream?ApiKey=token`

describe('the way a film takes', () => {
  it('is the short one where the server proves itself there', async () => {
    const home = await open()
    expect(await home.lookForHome()).toBe(true)
    expect(home.routed(FILM)).toBe(`${HOME}/jellyfin/Videos/a1/stream?ApiKey=token`)
    expect(home.unrouted(home.routed(FILM))).toBe(FILM)
    expect(home.routed('/zontv/preview/ab?api_key=token')).toBe(`${HOME}/zontv/preview/ab?api_key=token`)
    // Everything else stays where the sign-in is.
    for (const url of [`${PAGE}/jellyfin/Users/Me`, `${PAGE}/jellyfin/Items/a1/Images/Primary`, 'https://elsewhere.test/jellyfin/Videos/a1/stream']) expect(home.routed(url)).toBe(url)
  })

  it('tells a machine that has yet to prove itself nothing of the sign-in', async () => {
    there = 'another key'
    const home = await open()
    expect(await home.lookForHome()).toBe(false)
    expect(home.useAtHome.getState().place).toBe('away')
    expect(home.routed(FILM)).toBe(FILM)
    const sent = asked.filter((a) => a.url.startsWith(HOME))
    expect(sent.length).toBeGreaterThan(0)
    expect(JSON.stringify(sent)).not.toMatch(/token/i)
  })

  it('is the usual one without an address at home, or without https', async () => {
    told = undefined
    const home = await open()
    await home.lookForHome()
    expect(home.useAtHome.getState().place).toBe('off')
    vi.stubGlobal('location', new URL('http://192.168.1.10:3019/'))
    asked = []
    const plain = await open()
    await plain.lookForHome()
    expect(plain.useAtHome.getState().place).toBe('off')
    expect(asked).toEqual([])
  })

  it('turns back once nobody answers there', async () => {
    const home = await open()
    await home.lookForHome()
    there = undefined
    const answers: string[] = []
    const got = await home.viaHome(async (api) => {
      answers.push(api.basePath)
      if (api.basePath.startsWith(HOME)) throw new TypeError('Network Error')
      return 'how to play it'
    })
    expect(got).toBe('how to play it')
    expect(answers).toEqual([`${HOME}/jellyfin`, `${PAGE}/jellyfin`])
    await vi.waitFor(() => expect(home.useAtHome.getState().place).toBe('away'))
    expect(home.routed(FILM)).toBe(FILM)
  })

  it('takes a no from the server at home for a no', async () => {
    const home = await open()
    await home.lookForHome()
    const question = vi.fn(() => Promise.reject(Object.assign(new Error('403'), { response: { status: 403 } })))
    await expect(home.viaHome(question)).rejects.toThrow('403')
    expect(question).toHaveBeenCalledTimes(1)
  })

  it('knows a server that has started anew', async () => {
    const home = await open()
    await home.lookForHome()
    there = 'a new key'
    expect(await home.stillHome()).toBe(false)
    told = { addresses: [HOME], key: 'a new key' }
    expect(await home.lookForHome()).toBe(true)
  })

  it('brings up the browser’s question only when someone pressed for it', async () => {
    permission = 'prompt'
    const home = await open()
    await home.lookForHome()
    expect(home.useAtHome.getState().place).toBe('ask')
    expect(asked.some((a) => a.url.startsWith(HOME))).toBe(false)
    expect(await home.lookForHome({ press: true })).toBe(true)
    permission = 'denied'
    await home.lookForHome()
    expect(home.useAtHome.getState().place).toBe('blocked')
  })
})
