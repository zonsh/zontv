import { spawn, type ChildProcess } from 'node:child_process'
import { mkdtempSync, readFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { pinHash } from '@zontv/core'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { ADULT, fakeJellyfin, FILM } from './fakeJellyfin.ts'

/* ZonTV's accounts as an app meets them: the real server, in front of a Jellyfin that is made up. */

const BOSS = '0'.repeat(31) + '1'
const PARENT = '0'.repeat(31) + '2'
const KID = '0'.repeat(31) + '3'
const jf = await fakeJellyfin([
  { Id: PARENT, Name: 'parent', password: 'pä ss' },
  { Id: BOSS, Name: 'boss', password: 'boss', admin: true },
  { Id: KID, Name: 'kid', password: 'kid', hidden: [ADULT] },
])

const freePort = () =>
  new Promise<number>((ok) => {
    const s = createServer().listen(0, '127.0.0.1', () => {
      const { port } = s.address() as { port: number }
      s.close(() => ok(port))
    })
  })

const running: ChildProcess[] = []
async function start(env: Record<string, string>) {
  const port = await freePort()
  const dir = env.dir ?? mkdtempSync(join(tmpdir(), 'zontv-accounts-'))
  const child = spawn(process.execPath, ['--import', 'tsx', 'src/main.ts'], {
    env: {
      PATH: process.env.PATH,
      HOME: dir,
      PORT: String(port),
      JELLYFIN_URL: jf.url,
      ZONTV_ACCOUNTS_FILE: join(dir, 'accounts.db'),
      ZONTV_CATALOG_FILE: join(dir, 'catalog.db'),
      ZONTV_STATE_FILE: join(dir, 'state.json'),
      ...env,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  running.push(child)
  let log = ''
  for (const out of [child.stdout, child.stderr]) out.on('data', (text: Buffer) => (log += String(text)))
  const url = `http://127.0.0.1:${port}`
  for (let i = 0; i < 200; i++) {
    if (await fetch(`${url}/zontv/health`).then((r) => r.ok, () => false)) return { url, dir, child, log: () => log }
    await new Promise((ok) => setTimeout(ok, 50))
  }
  throw new Error(`the server didn't start: ${log}`)
}

let on: Awaited<ReturnType<typeof start>>
beforeAll(async () => void (on = await start({ ZONTV_ACCOUNTS: 'on' })), 30_000)
afterAll(() => {
  for (const child of running) child.kill()
  jf.stop()
})

let visitor = 0
/** An app on a device: what it holds, and how it asks. Each from an address of its own, unless told. */
class App {
  device?: string
  key?: string
  address = `203.0.113.${++visitor % 250}`
  readonly server: string
  constructor(server = on.url) {
    this.server = server
  }
  async ask(method: string, path: string, body?: unknown, extra: Record<string, string> = {}) {
    const res = await fetch(this.server + path, {
      method,
      redirect: 'manual',
      headers: {
        'X-Forwarded-For': this.address,
        Authorization: `MediaBrowser Client="ZonTV", Device="Living%20room", DeviceId="d", Version="1"${this.key ? `, Token="${this.key}"` : ''}`,
        ...(this.device && path.startsWith('/zontv/account') ? { 'X-ZonTV-Device': this.device } : {}),
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        ...extra,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    const text = await res.text()
    let json: Record<string, any> | undefined
    try {
      json = JSON.parse(text) as Record<string, any>
    } catch {
      // Not every answer is.
    }
    return { status: res.status, text, json, headers: res.headers }
  }
  async signIn(Username: string, Pw: string) {
    const res = await this.ask('POST', '/jellyfin/Users/AuthenticateByName', { Username, Pw }, { 'X-ZonTV-Accounts': '1', ...(this.device ? { 'X-ZonTV-Device': this.device } : {}) })
    if (res.status === 200) {
      this.key = res.json!.AccessToken
      this.device = res.json!.DeviceKey ?? this.device
    }
    return res
  }
  account(method: string, name: string, body?: unknown) {
    return this.ask(method, `/zontv/account/${name}`, body)
  }
  async open(profile: string, pin?: string) {
    const res = await this.account('POST', 'open', { profile, pin })
    if (res.status === 200) this.key = res.json!.AccessToken
    return res
  }
}

/** Every key Jellyfin has given out and still takes. */
const jellyfinKeys = () => [...jf.tokens.keys()]
const leaks = (text: string) => jellyfinKeys().some((key) => text.includes(key))

beforeEach(() => {
  jf.state.down = false
  jf.state.prefsDown = false
  jf.state.homeOnly.clear()
})

describe('signing in', () => {
  it('gives the app keys of ZonTV, and never one of Jellyfin', async () => {
    const app = new App()
    const res = await app.signIn('parent', 'pä ss')
    expect(res.status).toBe(200)
    expect(res.json!.AccessToken).toMatch(/^ztv_[\w-]{43}$/)
    expect(res.json!.DeviceKey).toMatch(/^ztvd_[\w-]{43}$/)
    expect(leaks(res.text)).toBe(false)
    for (const path of ['/jellyfin/Users/Me', `/jellyfin/Items/${FILM}/PlaybackInfo`, `/jellyfin//Items/${FILM}/PlaybackInfo/`, `/jellyfin/videos/${FILM}/master.m3u8`, '/jellyfin/moved']) {
      const answer = await app.ask('GET', path)
      expect(answer.status, path).toBeLessThan(400)
      expect(leaks(answer.text + JSON.stringify([...answer.headers])), path).toBe(false)
    }
    const playlist = await app.ask('GET', `/jellyfin/videos/${FILM}/master.m3u8`)
    expect(playlist.text).toContain(`ApiKey=${app.key}`)
    expect((await app.ask('GET', `/jellyfin/Items/${FILM}`)).json!.Name).toBe('Über')
  })

  it('keeps neither its own keys nor Jellyfin’s readable on disk', async () => {
    const app = new App()
    await app.signIn('parent', 'pä ss')
    const files = ['', '-wal'].map((suffix) => readFileSync(join(on.dir, `accounts.db${suffix}`), 'latin1')).join()
    expect(leaks(files)).toBe(false)
    expect(files).not.toContain(app.key)
    expect(files).not.toContain(app.device)
    expect(on.log()).not.toContain('ztv_')
  })

  it('takes a profile key in an address, as players send it, and passes the film as it is', async () => {
    const app = new App()
    await app.signIn('parent', 'pä ss')
    const { key } = app
    app.key = undefined
    for (const name of ['ApiKey', 'api_key', 'apikey', 'API_KEY']) expect((await app.ask('GET', `/jellyfin/videos/${FILM}/master.m3u8?a=b%20c&${name}=${key}`)).status, name).toBe(200)
    expect((await app.ask('GET', `/jellyfin/film.mkv?ApiKey=${key}`)).status).toBe(200)
  })

  it('packs what it had to read, where the app takes it packed', async () => {
    const app = new App()
    await app.signIn('parent', 'pä ss')
    const res = await app.ask('GET', `/jellyfin/Items/${FILM}`, undefined, { 'Accept-Encoding': 'gzip' })
    expect(res.headers.get('content-encoding')).toBe('gzip')
    expect(res.json!.Name).toBe('Über')
  })

  it('leaves an app that doesn’t ask for ZonTV’s accounts with Jellyfin', async () => {
    const app = new App()
    const res = await app.ask('POST', '/jellyfin/Users/AuthenticateByName', { Username: 'kid', Pw: 'kid' })
    expect(jellyfinKeys()).toContain(res.json!.AccessToken)
    app.key = res.json!.AccessToken
    expect((await app.ask('GET', '/jellyfin/Users/Me')).json!.Name).toBe('kid')
  })

  it('works with Quick Connect', async () => {
    const app = new App()
    const headers = { 'X-ZonTV-Accounts': '1' }
    expect((await app.ask('POST', '/jellyfin/Users/AuthenticateWithQuickConnect', { Secret: 'guess' }, headers)).status).toBe(401)
    const res = await app.ask('POST', '/jellyfin/Users/AuthenticateWithQuickConnect', { Secret: 'approved' }, headers)
    expect(res.json!.AccessToken).toMatch(/^ztv_/)
    expect(leaks(res.text)).toBe(false)
  })

  it('tells Jellyfin where a sign-in comes from, so an account kept to the home stays there', async () => {
    jf.state.homeOnly.add('parent')
    const app = new App()
    expect((await app.signIn('parent', 'pä ss')).status).toBe(403)
    expect(jf.seen.findLast((r) => /authenticatebyname/i.test(r.url))!.headers['x-forwarded-for']).toBe(app.address)
  })

  it('refuses made-up, foreign and mixed keys', async () => {
    const [a, b] = [new App(), new App()]
    await a.signIn('parent', 'pä ss')
    await b.signIn('kid', 'kid')
    expect((await a.ask('GET', `/jellyfin/Items/${FILM}?api_key=${b.key}`)).status).toBe(401)
    a.key = `ztv_${'A'.repeat(43)}`
    expect((await a.ask('GET', '/jellyfin/Users/Me')).status).toBe(401)
    expect((await a.ask('GET', '/zontv/previews')).status).toBe(401)
    // The device's key is no profile's.
    a.key = a.device
    expect((await a.ask('GET', '/jellyfin/Users/Me')).status).toBe(401)
    a.key = undefined
    expect((await a.account('POST', 'pin', { pin: null })).status).toBe(401)
    expect((await new App().account('GET', 'profiles')).status).toBe(401)
  })

  it('never asks another server than Jellyfin, whatever the path says', async () => {
    const app = new App()
    await app.signIn('parent', 'pä ss')
    const elsewhere = await fakeJellyfin([])
    const host = elsewhere.url.replace('http:', '')
    for (const path of [`/jellyfin/${host}/x.m3u8`, `/jellyfin${host}/PlaybackInfo`, `/jellyfin/\\${host}/x.m3u8`]) await app.ask('GET', path).catch(() => undefined)
    expect(elsewhere.seen).toEqual([])
    elsewhere.stop()
  })

  it('keeps Jellyfin’s API keys from every profile key', async () => {
    const app = new App()
    await app.signIn('boss', 'boss')
    for (const path of ['/Auth/Keys', '/auth/keys/', '/Users/%2e%2e/Auth/%4beys']) {
      const res = await app.ask('GET', `/jellyfin${path}`)
      expect(res.text, path).not.toContain('everything')
    }
  })
})

describe('guessing a password', () => {
  it('has to wait after eight, also when they are sent at once', async () => {
    const app = new App()
    const before = jf.seen.length
    const all = await Promise.all(Array.from({ length: 40 }, () => app.signIn('kid', 'wrong')))
    expect(all.filter((r) => r.status === 401)).toHaveLength(8)
    expect(all.filter((r) => r.status === 429)).toHaveLength(32)
    expect(jf.seen.slice(before).filter((r) => /authenticatebyname/i.test(r.url))).toHaveLength(8)
    // The right one waits as well; from another address it doesn't.
    expect((await app.signIn('kid', 'kid')).status).toBe(429)
    expect((await new App().signIn('kid', 'kid')).status).toBe(200)
  })

  it('counts an address over all names', async () => {
    const app = new App()
    const codes: number[] = []
    for (let i = 0; i < 45; i++) codes.push((await app.signIn(`somebody ${i}`, 'x')).status)
    expect(codes.filter((c) => c === 401)).toHaveLength(40)
    expect(codes.at(-1)).toBe(429)
  })

  it('doesn’t count while Jellyfin is away', async () => {
    const app = new App()
    jf.state.down = true
    for (let i = 0; i < 12; i++) expect((await app.signIn('kid', 'kid')).status).toBe(502)
    jf.state.down = false
    expect((await app.signIn('kid', 'kid')).status).toBe(200)
  })
})

describe('profiles on a device', () => {
  /** The living room: a parent with a PIN, a child without, and an admin. */
  async function livingRoom(pin = '4711') {
    const app = new App()
    await app.signIn('parent', 'pä ss')
    expect((await app.account('POST', 'pin', { pin })).status).toBe(204)
    await app.signIn('boss', 'boss')
    await app.signIn('kid', 'kid')
    return app
  }

  it('are listed, and say what each asks for', async () => {
    const app = await livingRoom()
    const { profiles } = (await app.account('GET', 'profiles')).json!
    expect(profiles).toEqual([
      { id: BOSS, name: 'boss', picture: 'picture-boss', admin: true, pin: false, ready: true },
      { id: KID, name: 'kid', picture: 'picture-kid', admin: false, pin: false, ready: true },
      { id: PARENT, name: 'parent', picture: 'picture-parent', admin: false, pin: true, ready: true },
    ])
  })

  it('open: a child’s at once, a parent’s with its PIN, an admin’s never without its password', async () => {
    const app = await livingRoom()
    expect((await app.open(KID)).status).toBe(200)
    const asked = await app.open(PARENT)
    expect([asked.status, asked.json]).toEqual([403, { needs: 'pin' }])
    const wrong = await app.open(PARENT, '0000')
    expect([wrong.status, wrong.json]).toEqual([403, { needs: 'pin', triesLeft: 4 }])
    const admin = await app.open(BOSS)
    expect([admin.status, admin.json]).toEqual([403, { needs: 'password' }])
    const right = await app.open(PARENT, '4711')
    expect(right.status).toBe(200)
    expect(leaks(right.text)).toBe(false)
    expect((await app.ask('GET', '/jellyfin/Users/Me')).json!.Name).toBe('parent')
  })

  it('keep a child from what is hidden from it, whatever it names', async () => {
    const app = await livingRoom()
    await app.open(KID)
    expect((await app.ask('GET', `/jellyfin/Items/${ADULT}`)).status).toBe(404)
    expect((await app.ask('GET', `/jellyfin/Items/${ADULT}?userId=${PARENT}`)).status).toBe(404)
    expect((await app.ask('GET', `/zontv/preview/${ADULT}`)).status).toBe(404)
    // Jellyfin itself gives a film to anyone who has its id.
    expect((await app.ask('GET', `/jellyfin/Videos/${FILM}/stream`)).status).toBe(200)
    expect((await app.ask('GET', `/jellyfin/Videos/${ADULT}/stream`)).status).toBe(404)
    expect((await app.ask('GET', `/jellyfin//videos/${ADULT}/stream/`)).status).toBe(404)
    expect((await new App().ask('GET', `/jellyfin/Videos/${ADULT}/stream`)).status).toBe(401)
    // The device's own key, or someone else's profile, opens nothing by itself.
    expect((await app.ask('GET', `/jellyfin/Items/${ADULT}?api_key=${app.device}`)).status).toBe(404)
    expect((await app.account('POST', 'open', { profile: PARENT, pin: { $ne: 1 } })).status).toBe(403)
    expect((await app.account('POST', 'open', { profile: [PARENT] })).status).toBe(400)
    expect((await app.account('POST', 'open', { profile: 'nobody' })).status).toBe(404)
  })

  it('let five PINs be tried, also when all ten thousand are sent at once', async () => {
    const app = await livingRoom('0042')
    const all = await Promise.all(Array.from({ length: 200 }, (_, i) => app.account('POST', 'open', { profile: PARENT, pin: String(i).padStart(4, '0') })))
    expect(all.filter((r) => r.status === 403)).toHaveLength(5)
    expect(all.filter((r) => r.status === 429)).toHaveLength(195)
    // Even the right one waits now; its password doesn't, and ends the wait.
    const wait = await app.open(PARENT, '0042')
    expect(wait.status).toBe(429)
    expect(wait.json!.waitMs).toBeGreaterThan(50_000)
    expect((await app.signIn('parent', 'pä ss')).status).toBe(200)
    expect((await app.open(PARENT, '0042')).status).toBe(200)
  })

  it('wait longer each time, on that device alone', async () => {
    const app = await livingRoom()
    const other = await livingRoom()
    const db = new DatabaseSync(join(on.dir, 'accounts.db'))
    const waits: number[] = []
    for (let lock = 0; lock < 4; lock++) {
      let last
      for (let i = 0; i < 5; i++) last = await app.open(PARENT, '0000')
      waits.push(Math.round(last!.json!.waitMs / 60_000))
      // Time passes.
      db.exec('UPDATE links SET pin_wait_until = 0')
    }
    db.close()
    expect(waits).toEqual([1, 2, 4, 8])
    expect((await other.open(PARENT, '4711')).status).toBe(200)
  })

  it('don’t open while nobody can say whether there is a PIN', async () => {
    const own = await start({ ZONTV_ACCOUNTS: 'on' })
    const app = new App(own.url)
    await app.signIn('parent', 'pä ss')
    jf.state.prefsDown = true
    expect((await app.open(PARENT)).status).toBe(503)
    expect((await app.account('GET', 'profiles')).json!.profiles[0].pin).toBe(true)
    own.child.kill()
  }, 20_000)

  it('ask for the password of whoever has become an admin since', async () => {
    const app = new App()
    await app.signIn('kid', 'kid')
    const kid = [...jf.tokens.values()].find((u) => u.Name === 'kid')!
    kid.admin = true
    try {
      expect((await app.open(KID)).json).toEqual({ needs: 'password' })
    } finally {
      kid.admin = false
    }
  })
})

describe('the PIN', () => {
  it('never reaches the app, nor is it changed by writing the settings back', async () => {
    const app = new App()
    await app.signIn('parent', 'pä ss')
    await app.account('POST', 'pin', { pin: '1357' })
    const hash = pinHash(PARENT, '1357')
    const path = `/jellyfin/DisplayPreferences/zontv?userId=${PARENT}&client=zontv`
    for (const p of [path, path.replace('zontv?', 'zontv/?'), path.replace('/zontv?', '/%7Aontv?')]) {
      const res = await app.ask('GET', p)
      expect(res.status, p).toBe(200)
      expect(res.text, p).not.toContain(hash)
    }
    const prefs = (await app.ask('GET', path)).json!
    expect(prefs.CustomPrefs.pin).toBe('on')
    for (const pin of ['on', '', undefined, 'ffffffff']) {
      expect((await app.ask('POST', path, { ...prefs, CustomPrefs: { language: 'de', pin } })).status).toBe(204)
      expect((jf.prefs.get(PARENT) as { CustomPrefs: object }).CustomPrefs).toEqual({ language: 'de', pin: hash })
    }
  })

  it('is the same one as on the apps that aren’t on ZonTV’s accounts, whichever changes it', async () => {
    const app = new App()
    await app.signIn('parent', 'pä ss')
    await app.account('POST', 'pin', { pin: '1111' })
    expect((await app.open(PARENT, '1111')).status).toBe(200)
    // The phone, with Jellyfin's key, changes it, then takes it off.
    const phone = new App()
    phone.key = (await phone.ask('POST', '/jellyfin/Users/AuthenticateByName', { Username: 'parent', Pw: 'pä ss' })).json!.AccessToken
    const path = `/jellyfin/DisplayPreferences/zontv?userId=${PARENT}&client=zontv`
    expect((await phone.ask('GET', path)).json!.CustomPrefs.pin).toBe(pinHash(PARENT, '1111'))
    await phone.ask('POST', path, { CustomPrefs: { pin: pinHash(PARENT, '2222') } })
    expect((await app.open(PARENT, '1111')).status).toBe(403)
    expect((await app.open(PARENT, '2222')).status).toBe(200)
    expect((await app.open(PARENT, '2222')).status).toBe(200)
    await phone.ask('POST', path, { CustomPrefs: { pin: '' } })
    expect((await app.open(PARENT)).status).toBe(200)
  })

  it('is four digits, and not an admin’s', async () => {
    const app = new App()
    await app.signIn('parent', 'pä ss')
    for (const pin of ['123', '12345', 'abcd', 1234, '', undefined, '１２３４']) expect((await app.account('POST', 'pin', { pin })).status, String(pin)).toBe(400)
    expect((await app.account('POST', 'pin', { pin: null })).status).toBe(204)
    await app.signIn('boss', 'boss')
    expect((await app.account('POST', 'pin', { pin: '1234' })).status).toBe(403)
  })
})

describe('moving in', () => {
  const old = async (name: string, password: string) => {
    const app = new App()
    app.key = (await app.ask('POST', '/jellyfin/Users/AuthenticateByName', { Username: name, Pw: password })).json!.AccessToken
    return app
  }

  it('swaps a Jellyfin sign-in for ZonTV’s, and nobody signs in again', async () => {
    const app = await old('kid', 'kid')
    const jellyfin = app.key!
    const res = await app.account('POST', 'move-in', {})
    expect(res.status).toBe(200)
    expect(res.text).not.toContain(jellyfin)
    app.key = res.json!.AccessToken
    expect((await app.ask('GET', '/jellyfin/Users/Me')).json!.Name).toBe('kid')
    expect(jf.tokens.has(jellyfin)).toBe(true)
  })

  it('is one device, moved in twice (an answer lost, two tabs at once)', async () => {
    const app = await old('kid', 'kid')
    const [a, b] = (await Promise.all([app.account('POST', 'move-in', {}), app.account('POST', 'move-in', {})])).map((r) => r.json!)
    const tabs = [a!, b!].map((answer) => Object.assign(new App(), { key: answer.AccessToken, device: answer.DeviceKey }) as App)
    for (const tab of tabs) {
      expect((await tab.ask('GET', '/jellyfin/Users/Me')).status).toBe(200)
      expect((await tab.open(KID)).status).toBe(200)
    }
    const { devices } = (await tabs[0]!.account('GET', 'devices')).json!
    expect(devices.filter((d: { here: boolean }) => d.here)).toHaveLength(1)
  })

  it('brings the others of a device along without opening them', async () => {
    const app = await old('kid', 'kid')
    app.device = (await app.account('POST', 'move-in', {})).json!.DeviceKey
    app.key = (await old('parent', 'pä ss')).key
    const res = await app.account('POST', 'move-in', { open: false })
    expect(res.json!.AccessToken).toBeUndefined()
    expect(res.json!.DeviceKey).toBeUndefined()
    expect((await app.account('GET', 'profiles')).json!.profiles.map((p: { name: string }) => p.name)).toEqual(['kid', 'parent'])
  })

  it('takes only a key Jellyfin takes', async () => {
    const app = new App()
    expect((await app.account('POST', 'move-in', {})).status).toBe(400)
    app.key = 'c'.repeat(32)
    expect((await app.account('POST', 'move-in', {})).status).toBe(401)
    await app.signIn('kid', 'kid')
    expect((await app.account('POST', 'move-in', {})).status).toBe(400)
  })
})

describe('ending a sign-in', () => {
  it('signs out one profile here, and leaves the others', async () => {
    const app = new App()
    await app.signIn('kid', 'kid')
    const kid = app.key
    const keys = jellyfinKeys()
    await app.signIn('parent', 'pä ss')
    const parent = app.key
    app.key = kid
    // As the app has always signed out.
    expect((await app.ask('POST', '/jellyfin/Sessions/Logout')).status).toBe(204)
    expect((await app.ask('GET', '/jellyfin/Users/Me')).status).toBe(401)
    expect((await app.ask('GET', '/zontv/previews')).status).toBe(401)
    expect((await app.open(KID)).status).toBe(404)
    expect(jf.tokens.has(keys.at(-1)!)).toBe(false)
    app.key = parent
    expect((await app.ask('GET', '/jellyfin/Users/Me')).status).toBe(200)
  })

  it('puts a profile down without signing it out', async () => {
    const app = new App()
    await app.signIn('kid', 'kid')
    expect((await app.account('POST', 'close')).status).toBe(204)
    expect((await app.ask('GET', '/jellyfin/Users/Me')).status).toBe(401)
    expect((await app.open(KID)).status).toBe(200)
  })

  it('takes a profile off the device without opening it', async () => {
    const app = new App()
    await app.signIn('parent', 'pä ss')
    await app.signIn('kid', 'kid')
    expect((await app.account('POST', 'remove', { profile: PARENT })).status).toBe(204)
    expect((await app.open(PARENT, '1234')).status).toBe(404)
    expect((await app.open(KID)).status).toBe(200)
  })

  it('works from another device: one’s own; an admin’s, everyone’s; nobody else’s', async () => {
    const [phone, tv, kid, boss] = [new App(), new App(), new App(), new App()]
    await phone.signIn('parent', 'pä ss')
    await tv.signIn('parent', 'pä ss')
    await kid.signIn('kid', 'kid')
    await boss.signIn('boss', 'boss')
    const here = async (app: App) => (await app.account('GET', 'devices')).json!.devices.find((d: { here: boolean }) => d.here)
    const tvId = (await here(tv)).id as string
    expect((await here(tv)).name).toBe('Living room')
    expect((await kid.account('GET', 'devices')).text).not.toContain('parent')
    expect((await kid.account('POST', 'devices/end', { device: tvId })).status).toBe(404)
    expect((await tv.ask('GET', '/jellyfin/Users/Me')).status).toBe(200)
    expect((await phone.account('POST', 'devices/end', { device: tvId })).status).toBe(204)
    expect((await tv.ask('GET', '/jellyfin/Users/Me')).status).toBe(401)
    expect((await tv.account('GET', 'profiles')).status).toBe(401)
    expect((await phone.ask('GET', '/jellyfin/Users/Me')).status).toBe(200)
    expect((await boss.account('POST', 'devices/end', { device: (await here(kid)).id })).status).toBe(204)
    expect((await kid.ask('GET', '/jellyfin/Users/Me')).status).toBe(401)
  })

  it('tells Jellyfin later, where it is away just then', async () => {
    const own = await start({ ZONTV_ACCOUNTS: 'on' })
    const app = new App(own.url)
    await app.signIn('kid', 'kid')
    const jellyfin = jellyfinKeys().at(-1)!
    jf.state.down = true
    expect((await app.account('POST', 'signout')).status).toBe(204)
    expect(jf.tokens.has(jellyfin)).toBe(true)
    jf.state.down = false
    own.child.kill()
    await start({ ZONTV_ACCOUNTS: 'on', dir: own.dir })
    await expect.poll(() => jf.tokens.has(jellyfin)).toBe(false)
  }, 20_000)

  it('follows Jellyfin: a sign-in ended there asks for the password', async () => {
    const app = new App()
    await app.signIn('kid', 'kid')
    jf.tokens.delete(jellyfinKeys().at(-1)!)
    expect((await app.ask('GET', '/jellyfin/Users/Me')).status).toBe(401)
    expect((await app.account('GET', 'profiles')).json!.profiles[0].ready).toBe(false)
    expect((await app.open(KID)).json).toEqual({ needs: 'password' })
    expect((await app.signIn('kid', 'kid')).json!.DeviceKey).toBeUndefined()
    expect((await app.account('GET', 'profiles')).json!.profiles).toHaveLength(1)
  })
})

describe('the server', () => {
  it('stays up whatever it is sent', async () => {
    const app = new App()
    const header = { Authorization: 'MediaBrowser Device="%", DeviceId="%E0%A4%A", Token="ztv_%"' }
    await app.ask('GET', '/zontv/home', undefined, header)
    await app.ask('GET', '/jellyfin/Users/Me', undefined, header)
    await app.ask('GET', '/jellyfin/%E0%A4%A?ApiKey=ztv_x')
    await app.ask('POST', '/jellyfin/Users/AuthenticateByName', undefined, { ...header, 'X-ZonTV-Accounts': '1' })
    const long = await fetch(`${on.url}/zontv/account/open`, { method: 'POST', body: 'x'.repeat(100_000), headers: { 'X-ZonTV-Device': 'ztvd_x' } }).catch(() => undefined)
    expect([undefined, 401, 413]).toContain(long?.status)
    for (const name of ['', 'nothing', '__proto__', 'constructor', '../account/open']) expect((await app.account('GET', name)).status).not.toBe(500)
    expect(on.child.exitCode).toBeNull()
    expect((await app.ask('GET', '/zontv/health')).json).toMatchObject({ app: 'zontv', accounts: true })
  })

  it('is as it was without the setting', async () => {
    const off = await start({})
    const app = new App(off.url)
    expect((await app.ask('GET', '/zontv/health')).json).not.toHaveProperty('accounts')
    const res = await app.ask('POST', '/jellyfin/Users/AuthenticateByName', { Username: 'kid', Pw: 'kid' }, { 'X-ZonTV-Accounts': '1' })
    expect(jellyfinKeys()).toContain(res.json!.AccessToken)
    expect(res.json!.DeviceKey).toBeUndefined()
    app.key = res.json!.AccessToken
    expect((await app.ask('GET', `/jellyfin/videos/${FILM}/master.m3u8`)).text).toContain(app.key)
    expect((await app.account('POST', 'move-in', {})).status).toBe(405)
    // Turned off again, ZonTV's keys open nothing.
    const other = new App()
    await other.signIn('kid', 'kid')
    app.key = other.key
    expect((await app.ask('GET', '/jellyfin/Users/Me')).status).toBe(401)
    expect(() => readFileSync(join(off.dir, 'accounts.db'))).toThrow()
  }, 20_000)
})
