// Starts the app on its own profile and talks to its pages over Chromium's debugging port.
import { execFileSync, spawn } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'

export { sleep }
export const here = fileURLToPath(new URL('.', import.meta.url))
const electron = join(here, '../node_modules/.bin/electron')

export async function until(what, check, ms = 12000) {
  const end = Date.now() + ms
  for (;;) {
    const got = await Promise.resolve().then(check).catch(() => undefined)
    if (got) return got
    if (Date.now() > end) throw new Error(`never: ${what}`)
    await sleep(80)
  }
}

export class App {
  constructor({ program = process.env.ZONTV_APP, port = 9333, lang = 'en-US', home = mkdtempSync(join(tmpdir(), 'zontv-e2e-')) } = {}) {
    Object.assign(this, { program, port, lang, home, profile: join(home, 'profile'), opened: join(home, 'opened.txt'), log: '' })
    // What would open a browser writes down what it was asked for.
    mkdirSync(join(home, 'bin'), { recursive: true })
    writeFileSync(join(home, 'bin/xdg-open'), `#!/bin/sh\necho "$1" >> "${this.opened}"\n`)
    chmodSync(join(home, 'bin/xdg-open'), 0o755)
    mkdirSync(join(home, '.config'), { recursive: true })
    writeFileSync(join(home, '.config/user-dirs.dirs'), 'XDG_DOWNLOAD_DIR="$HOME/Downloads"\n')
  }

  get env() {
    return { ...process.env, HOME: this.home, XDG_CONFIG_HOME: join(this.home, '.config'), PATH: `${this.home}/bin:/usr/local/bin:/usr/bin:/bin`, LANGUAGE: this.lang, LANG: `${this.lang.replace('-', '_')}.UTF-8` }
  }

  /** The program with these arguments; the packaged app where ZONTV_APP names it. */
  spawn(...args) {
    const [program, first] = this.program ? [this.program, []] : [electron, [join(here, '..')]]
    return spawn(program, [...first, `--user-data-dir=${this.profile}`, `--lang=${this.lang}`, ...args], { env: this.env })
  }

  async start(...args) {
    this.child = this.spawn(`--remote-debugging-port=${this.port}`, ...args)
    this.gone = new Promise((done) => this.child.once('exit', done))
    for (const out of [this.child.stdout, this.child.stderr]) out.on('data', (text) => (this.log += text))
    this.cover = await this.page((url) => url.startsWith('zontv://'))
    return this
  }

  async page(is) {
    const target = await until('a page to talk to', async () => (await (await fetch(`http://127.0.0.1:${this.port}/json`)).json()).find((t) => t.type === 'page' && is(t.url)))
    return new Page(target.webSocketDebuggerUrl).open()
  }

  /** The server's page, once there is one (or a new one, its process having died). */
  async open() {
    this.web = await this.page((url) => url.startsWith('http'))
  }

  settings() {
    return JSON.parse(readFileSync(join(this.profile, 'settings.json'), 'utf8'))
  }
  outside() {
    return existsSync(this.opened) ? readFileSync(this.opened, 'utf8').trim().split('\n') : []
  }
  /** Which screen of its own the app shows, or 'gone'. */
  at() {
    return this.cover.run('document.querySelector("main").dataset.at')
  }
  async stop() {
    this.child.kill()
    await Promise.race([this.gone, sleep(4000)])
  }
}

export class Page {
  /** Called with what the page tells by itself, by the domain's name and event. */
  onEvent = () => undefined

  constructor(url) {
    Object.assign(this, { url, next: 1, waiting: new Map() })
  }
  async open() {
    this.socket = new WebSocket(this.url)
    await new Promise((open, no) => Object.assign(this.socket, { onopen: open, onerror: no }))
    this.socket.onmessage = ({ data }) => {
      const { id, result, error, method, params } = JSON.parse(data)
      if (method) return this.onEvent(method, params)
      const waits = this.waiting.get(id)
      this.waiting.delete(id)
      if (error) waits?.[1](new Error(error.message))
      else waits?.[0](result)
    }
    return this
  }
  send(method, params = {}) {
    const id = this.next++
    this.socket.send(JSON.stringify({ id, method, params }))
    return Promise.race([new Promise((...both) => this.waiting.set(id, both)), sleep(30000).then(() => Promise.reject(new Error(`no answer to ${method}`)))])
  }
  async run(expression) {
    const { result, exceptionDetails } = await this.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true })
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text)
    return result.value
  }
}

/** The whole screen, the window's own buttons included (which no page can see). */
export function shot(file) {
  try {
    execFileSync('import', ['-window', 'root', file], { stdio: 'ignore' })
  } catch {
    console.log(`  (no picture: ImageMagick's import isn't there)`)
  }
}

/** Keys as the keyboard sends them ("ctrl+comma"), to the window in front. A page's own debugging port can't press the app's. */
export function press(keys) {
  execFileSync('xdotool', ['key', '--clearmodifiers', keys])
}
