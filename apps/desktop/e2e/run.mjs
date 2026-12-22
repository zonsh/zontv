// The app itself, from its first start to a crashed page, on a computer with a screen (or Xvfb):
//   pnpm --filter desktop e2e        needs xdotool, and ImageMagick for pictures; with ZONTV_APP=<program> the packaged one; SHOTS=<folder> keeps pictures
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { App, press, shot, sleep, until } from './app.mjs'
import { serve } from './server.mjs'

const shots = process.env.SHOTS
if (shots) mkdirSync(shots, { recursive: true })
const picture = (name) => shots && shot(join(shots, `${name}.png`))
let failed = 0
async function check(name, run) {
  try {
    const told = await run()
    console.log(`ok    ${name}${told ? `: ${told}` : ''}`)
  } catch (error) {
    failed++
    console.log(`FAIL  ${name}\n      ${String(error.stack ?? error).split('\n').slice(0, 8).join('\n      ')}`)
  }
}

if (process.getuid?.() === 0) throw new Error('Not as root: the app keeps its pages in a sandbox, and root has none.')
const server = await serve()
const app = new App()
await app.start()
const { cover } = app
/** Always the page there is now: one that died has another in its place. */
const web = new Proxy({}, { get: (_, name) => app.web[name].bind(app.web) })
const type = (text) => cover.run(`(() => { const f = document.querySelector('input'); f.value = ${JSON.stringify(text)}; f.dispatchEvent(new Event('input')); f.form.requestSubmit() })()`)
const said = () => cover.run('document.querySelector(".said strong")?.textContent')

await check('the first start asks for the server', async () => {
  await until('welcome', async () => (await app.at()) === 'welcome')
  await sleep(900)
  picture('welcome')
  assert.equal(await cover.run('document.activeElement.id'), 'address')
  assert.equal(await cover.run('document.fonts.check("40px Licht Serif")'), true)
})
await check('an address that isn’t one, and one where nobody is', async () => {
  await type('ftp://nas')
  assert.equal(await until('a word on it', said), 'This isn’t an address.')
  await type('http://tv.example.com')
  assert.equal(await until('a word on it', said), 'This address needs https.')
  await type('127.0.0.1:1')
  await until('nobody', async () => (await said()) === 'The server doesn’t answer.')
  picture('nobody')
})
await check('ZonTV’s address opens it, once it has painted', async () => {
  await type(`127.0.0.1:${server.port}`)
  await until('the page', async () => (await app.at()) === 'gone')
  await app.open()
  await sleep(500)
  picture('page')
  assert.equal(await web.run('location.origin'), server.url)
  assert.equal(app.settings().server, server.url)
})
await check('the page leaves room for the window’s buttons', async () => {
  const [start, end, width] = await web.run(`[document.querySelector('#start'), document.querySelector('#end')].map((e) => e.getBoundingClientRect()).map((r, i) => i ? r.right : r.left).concat(innerWidth)`)
  const [left, right] = await web.run(`['--window-controls', '--window-controls-end'].map((v) => parseInt(document.documentElement.style.getPropertyValue(v)))`)
  assert.ok(left + right > 60, `${left} ${right}`)
  assert.ok(start >= left && end <= width - right)
  return `${left}px left, ${right}px right of ${width}`
})
await check('nothing of the app is there for the page', async () => {
  assert.deepEqual(await web.run(`['app', 'require', 'process', 'module', 'ipcRenderer', 'electron'].filter((n) => n in window && !(window[n] instanceof Node))`), [])
  const agent = await web.run('navigator.userAgent')
  assert.match(agent, /Chrome\/\d.*ZonTVDesktop\/\d/)
  assert.doesNotMatch(agent, /Electron/)
  assert.equal(await web.run('matchMedia("(display-mode: standalone)").matches'), false)
  return agent
})
await check('what a page may ask for is refused, but for full screen and copying', async () => {
  const state = (name) => web.run(`navigator.permissions.query({ name: '${name}' }).then((p) => p.state, () => 'none')`)
  for (const name of ['geolocation', 'camera', 'microphone', 'notifications', 'midi']) assert.equal(await state(name), 'denied', name)
  assert.notEqual(await web.run('navigator.mediaDevices.getUserMedia({ audio: true }).then(() => "given", (e) => e.name)'), 'given')
  assert.equal(await web.run('navigator.clipboard.writeText("x").then(() => "copied", (e) => e.name)'), 'copied')
})
await check('links elsewhere open in the browser, and the window stays', async () => {
  for (const id of ['away', 'window', 'odd']) await web.run(`document.querySelector('#${id}').click()`)
  await web.run('void window.open("https://example.com/opened")')
  await web.run('void (location.href = "/away")')
  await until('the browser', () => app.outside().length >= 4)
  await sleep(300)
  assert.deepEqual(app.outside().toSorted(), ['film', 'new', 'opened', 'redirected'].map((p) => `https://example.com/${p}`))
  assert.equal(await web.run('location.origin'), server.url)
  await web.run('document.querySelector("#here").click()')
  await until('its own link', () => web.run('location.pathname === "/two"'))
})
await check('a download goes to Downloads and replaces nothing', async () => {
  for (const name of ['film.srt', 'film (2).srt']) {
    await web.run('document.querySelector("#file").click()')
    await until(name, () => existsSync(join(app.home, 'Downloads', name)))
  }
})
await check('the keys: back, zoom, full screen', async () => {
  press('alt+Left')
  await until('back', () => web.run('location.pathname === "/"'))
  const wide = await web.run('innerWidth')
  press('ctrl+plus')
  await until('larger', () => app.settings().zoom === 1.1)
  assert.ok((await web.run('innerWidth')) < wide)
  picture('zoomed')
  press('ctrl+0')
  await until('as it was', () => app.settings().zoom === 1)
  press('F11')
  await until('no buttons in full screen', () => web.run(`document.documentElement.style.getPropertyValue('--window-controls-end') === '0px' && innerHeight === screen.height`))
  picture('fullscreen')
  press('F11')
  await until('and back', () => web.run(`document.documentElement.style.getPropertyValue('--window-controls-end') !== '0px'`))
})
await check('the player’s idle hides the window’s buttons, and its end shows them', async () => {
  await web.run(`document.querySelector('main').insertAdjacentHTML('beforeend', '<div data-slot="video-player">'); document.querySelector('[data-slot=video-player]').dataset.idle = ''`)
  await until('the strip is gone', () => web.run('document.querySelector("[data-window-drag]").hidden'))
  await sleep(300)
  picture('idle')
  await web.run('document.querySelector("[data-slot=video-player]").remove()')
  await until('and back', () => web.run('!document.querySelector("[data-window-drag]").hidden'))
})
await check('Ctrl+, asks for the server over the page, Escape leaves it', async () => {
  press('ctrl+comma')
  await until('settings', async () => (await app.at()) === 'settings')
  await sleep(400)
  picture('settings')
  assert.equal(await cover.run('document.querySelector("input").value'), server.url)
  press('Escape')
  await until('gone', async () => (await app.at()) === 'gone')
})
await check('a second start comes to the first', async () => {
  const second = app.spawn('--server-settings')
  const code = await Promise.race([new Promise((done) => second.once('exit', done)), sleep(8000).then(() => 'still running')])
  assert.equal(code, 0)
  await until('settings', async () => (await app.at()) === 'settings')
  await cover.run('document.querySelector(".close").click()')
  await until('gone', async () => (await app.at()) === 'gone')
})
await check('a page whose process dies is loaded again, three times a minute', async () => {
  for (let n = 0; n < 3; n++) {
    void web.send('Page.crash').catch(() => undefined)
    await until('its loss is seen', async () => (await app.at()) !== 'gone')
    await until('the page again', async () => (await app.at()) === 'gone', 15000)
    await app.open()
  }
  void web.send('Page.crash').catch(() => undefined)
  await until('given up', async () => (await app.at()) === 'crashed')
  await sleep(300)
  picture('crashed')
  await cover.run('document.querySelector("button.primary").click()')
  await until('the page again', async () => (await app.at()) === 'gone')
  await app.open()
})
await check('a server that fails is said, and tried again by itself', async () => {
  server.status = 502
  press('F5')
  await until('failed', async () => (await app.at()) === 'failed')
  assert.match(await cover.run('document.querySelector("main").innerText'), /error 502/)
  await sleep(300)
  picture('failed')
  server.status = 200
  await until('the page again', async () => (await app.at()) === 'gone', 15000)
})
await check('closed, it is done, and the next start opens where it was', async () => {
  press('ctrl+q')
  assert.equal(await Promise.race([app.gone, sleep(6000).then(() => 'still running')]), 0)
  await app.start()
  await until('the page', async () => (await app.at()) === 'gone')
  await app.stop()
  await server.stop()
  await app.start()
  await until('nobody there', async () => (await app.at()) === 'failed')
  await sleep(300)
  picture('offline')
  await app.stop()
})
await check('in German, on a desktop that has its windows’ buttons on the left', async () => {
  const other = new App({ lang: 'de', port: 9334 })
  mkdirSync(join(other.home, '.config/gtk-3.0'), { recursive: true })
  writeFileSync(join(other.home, '.config/gtk-3.0/settings.ini'), '[Settings]\ngtk-decoration-layout=close,minimize,maximize:\n')
  await other.start()
  await until('welcome', async () => (await other.at()) === 'welcome')
  assert.equal(await other.cover.run('document.querySelector("h1").textContent'), 'Wo ist dein ZonTV?')
  await sleep(700)
  picture('german')
  const back = await serve()
  await other.cover.run(`app.find(${JSON.stringify(back.url)})`)
  await until('the page', async () => (await other.at()) === 'gone')
  await other.open()
  await sleep(500)
  picture('buttons-left')
  const [left, right] = await other.web.run(`['--window-controls', '--window-controls-end'].map((v) => parseInt(document.documentElement.style.getPropertyValue(v)))`)
  assert.ok(left > 60 && right === 0, `${left} ${right}`)
  await other.stop()
  await back.stop()
  return `${left}px left, ${right}px right`
})

const noise = app.log.split('\n').filter((line) => /Error|Uncaught|Unhandled/.test(line) && !/dbus|gpu|vaapi|libva|viz|gl_|EGL|angle/i.test(line))
if (noise.length) console.log(`\nThe app's own log:\n${[...new Set(noise)].slice(0, 20).join('\n')}`)
process.exit(failed ? 1 : 0)
