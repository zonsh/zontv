import { beforeEach, describe, expect, it, vi } from 'vitest'

/* What of a sign-in stays in the browser, with ZonTV's accounts on and off. */

const SERVER = 'http://tv.test/jellyfin'
const JELLYFIN_KEY = { anna: 'a'.repeat(32), ben: 'b'.repeat(32) }

class Kept implements Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> {
  readonly held = new Map<string, string>()
  getItem = (key: string) => this.held.get(key) ?? null
  setItem = (key: string, value: string) => void this.held.set(key, value)
  removeItem = (key: string) => void this.held.delete(key)
  get text() {
    return [...this.held.values()].join('\n')
  }
}

let browser: Kept
let tab: Kept
let offered: boolean
const post = vi.fn<(path: string, headers: Record<string, string>, data: unknown) => { data: unknown }>()

/** A page opened: its modules anew, over what the browser holds. */
async function openPage() {
  vi.resetModules()
  vi.doMock('axios', async (original) => {
    const real = await original<typeof import('axios')>()
    const refuse = (status: number, data?: unknown) => Promise.reject(Object.assign(new Error(String(status)), { isAxiosError: true, response: { status, data } }))
    return {
      ...real,
      default: {
        ...real.default,
        create: real.default.create,
        get: () => Promise.resolve({ data: { app: 'zontv', ...(offered && { accounts: true }) } }),
        request: ({ url, headers, data }: { url: string; headers: Record<string, string>; data: unknown }) => {
          const answer = post(url.replace('/zontv/account/', ''), headers, data) as { data: unknown; status?: number }
          return answer.status ? refuse(answer.status, answer.data) : Promise.resolve(answer)
        },
      },
    }
  })
  return import('./session')
}

const before = (session: string | null) => {
  const profile = (name: 'anna' | 'ben') => ({ serverUrl: SERVER, accessToken: JELLYFIN_KEY[name], userId: name, userName: name })
  browser.setItem('zontv.session', JSON.stringify({ state: { session: session && profile(session as 'anna'), profiles: [profile('anna'), profile('ben')] }, version: 1 }))
}

beforeEach(() => {
  browser = new Kept()
  tab = new Kept()
  offered = true
  vi.stubGlobal('localStorage', browser)
  vi.stubGlobal('sessionStorage', tab)
  vi.stubGlobal('window', { localStorage: browser, addEventListener: () => undefined })
  vi.stubGlobal('location', { origin: 'http://tv.test', href: 'http://tv.test/' })
  vi.stubGlobal('__ZONTV_VERSION__', '0')
  vi.stubGlobal('__ZONTV_COMMIT__', 'test')
  post.mockReset()
  post.mockImplementation((path, headers, data) => {
    if (path === 'move-in') {
      const who = /Token="(\w)/.exec(headers.Authorization!)![1]
      return { data: { User: {}, ...(headers['X-ZonTV-Device'] ? {} : { DeviceKey: 'ztvd_1' }), ...((data as { open: boolean }).open && { AccessToken: `ztv_${who}` }) } }
    }
    if (path === 'open') return { data: { AccessToken: `ztv_${(data as { profile: string }).profile}`, User: { Id: (data as { profile: string }).profile, Name: 'x' } } }
    return { data: undefined }
  })
})

describe('without ZonTV’s accounts', () => {
  it('stays as it was', async () => {
    offered = false
    before('anna')
    const { useSession, moveToAccounts } = await openPage()
    await moveToAccounts(true)
    expect(post).not.toHaveBeenCalled()
    expect(useSession.getState().session?.accessToken).toBe(JELLYFIN_KEY.anna)
    useSession.getState().switchTo('ben')
    expect(JSON.parse(browser.getItem('zontv.session')!).state.session.accessToken).toBe(JELLYFIN_KEY.ben)
    expect(browser.text + tab.text).not.toMatch(/ztvd?_/)
  })
})

describe('moving over to ZonTV’s accounts', () => {
  it('leaves nobody signed out, and no key of Jellyfin’s', async () => {
    before('anna')
    const { useSession, moveToAccounts } = await openPage()
    await moveToAccounts(true)
    const { session, profiles, device } = useSession.getState()
    expect(session).toMatchObject({ userId: 'anna', accessToken: 'ztv_a' })
    expect(profiles.map((p) => [p.userId, p.accessToken])).toEqual([['anna', ''], ['ben', '']])
    expect(device).toBe('ztvd_1')
    expect(browser.text + tab.text).not.toMatch(/a{32}|b{32}/)
    // The second went to the first one's device, and wasn't opened.
    expect(post.mock.calls.map(([, headers, data]) => [headers['X-ZonTV-Device'], data])).toEqual([[undefined, { open: true }], ['ztvd_1', { open: false }]])
  })

  it('opens nobody while the visit hasn’t said who is watching', async () => {
    before('anna')
    const { useSession, moveToAccounts } = await openPage()
    await moveToAccounts(false)
    expect(useSession.getState().session).toBeNull()
    expect(post.mock.calls.map(([, , data]) => data)).toEqual([{ open: false }, { open: false }])
  })

  it('keeps the key where the server didn’t answer, and drops one Jellyfin no longer takes', async () => {
    before('anna')
    post.mockImplementation((_, headers) => ({ data: undefined, status: headers.Authorization!.includes(JELLYFIN_KEY.anna) ? 503 : 401 }))
    const { useSession, moveToAccounts } = await openPage()
    await moveToAccounts(true)
    expect(useSession.getState().profiles.map((p) => p.accessToken)).toEqual([JELLYFIN_KEY.anna, ''])
    expect(useSession.getState().session?.accessToken).toBe(JELLYFIN_KEY.anna)
  })
})

describe('on ZonTV’s accounts', () => {
  it('a reload stays with the profile; a new visit asks who is watching', async () => {
    before('anna')
    const first = await openPage()
    await first.moveToAccounts(true)
    expect(browser.text).not.toContain('ztv_')
    expect((await openPage()).useSession.getState().session?.accessToken).toBe('ztv_a')
    tab = new Kept()
    vi.stubGlobal('sessionStorage', tab)
    const visit = await openPage()
    expect(visit.useSession.getState().session).toBeNull()
    expect(visit.useSession.getState().profiles).toHaveLength(2)
  })

  it('a device with one profile opens on it', async () => {
    const { useSession } = await openPage()
    useSession.getState().adopt(SERVER, { AccessToken: 'ztv_x', DeviceKey: 'ztvd_x', User: { Id: 'anna', Name: 'anna' } })
    tab = new Kept()
    vi.stubGlobal('sessionStorage', tab)
    expect((await openPage()).useSession.getState().session?.accessToken).toBe('ztv_x')
  })

  it('switching ends the last profile’s key, and keeps everyone’s place', async () => {
    before('anna')
    const { useSession, moveToAccounts } = await openPage()
    await moveToAccounts(true)
    const answer = await useSession.getState().open('ben')
    expect(useSession.getState().session?.userId).toBe('anna')
    if ('enter' in answer) answer.enter()
    expect(useSession.getState().session).toMatchObject({ userId: 'ben', accessToken: 'ztv_ben' })
    expect(useSession.getState().profiles.map((p) => p.userId)).toEqual(['anna', 'ben'])
    const close = post.mock.calls.find(([path]) => path === 'close')
    expect(close?.[1].Authorization).toContain('Token="ztv_a"')
  })

  it.each([
    [403, { needs: 'pin' }, undefined, { why: 'pin' }],
    [403, { needs: 'pin', triesLeft: 0, waitMs: 60_000 }, '1234', { why: 'wrongPin', waitMs: 60_000 }],
    [429, { waitMs: 5_000 }, '1234', { why: 'wait', waitMs: 5_000 }],
    [403, { needs: 'password' }, undefined, { why: 'password' }],
    [403, { needs: 'nothing' }, undefined, { why: 'refused' }],
    [404, undefined, undefined, { why: 'password' }],
  ])('says why a profile didn’t open (%i %o)', async (status, data, pin, why) => {
    const { useSession } = await openPage()
    post.mockImplementation(() => ({ status, data }))
    expect(await useSession.getState().open('anna', pin)).toEqual(why)
    expect(useSession.getState().session).toBeNull()
  })

  it('fails where there was no answer, rather than opening', async () => {
    const { useSession } = await openPage()
    post.mockImplementation(() => ({ status: 503, data: undefined }))
    await expect(useSession.getState().open('anna')).rejects.toThrow()
  })
})
