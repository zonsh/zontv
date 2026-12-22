import assert from 'node:assert/strict'
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import { test } from 'node:test'
import { freeName } from '../src/files.ts'
import { keyDoes, type Key } from '../src/keys.ts'
import { originOf } from '../src/server.ts'
import { nextZoom, place, read, write } from '../src/settings.ts'
import { words } from '../src/words.ts'

test('settings are kept, and a damaged file is a first start', () => {
  const folder = mkdtempSync(join(tmpdir(), 'zontv-'))
  const file = join(folder, 'deeper/settings.json')
  try {
    assert.deepEqual(read(file), { server: undefined, zoom: 1, window: undefined })
    const window = { x: 10, y: 20, width: 1000, height: 700, maximized: true }
    write(file, { server: 'http://nas:3019', zoom: 1.25, window })
    assert.deepEqual(read(file), { server: originOf('http://nas:3019'), zoom: 1.25, window })
    assert.deepEqual(readdirSync(join(folder, 'deeper')), ['settings.json'])
    for (const text of ['', '{"server":', 'null', '[]', '{"server":7,"zoom":"big","window":{"x":null}}', '{"server":"file:///etc/passwd","zoom":3}']) {
      writeFileSync(file, text)
      assert.deepEqual(read(file), { server: undefined, zoom: 1, window: undefined }, text)
    }
  } finally {
    rmSync(folder, { recursive: true })
  }
})

test('the window opens where it was, unless that is gone', () => {
  const laptop = { x: 0, y: 0, width: 1536, height: 824 }
  const tv = { x: 1536, y: 0, width: 3840, height: 2160 }
  const onTv = { x: 2000, y: 100, width: 2000, height: 1200 }
  assert.deepEqual(place(undefined, [laptop]), { width: 1280, height: 800 })
  assert.deepEqual(place(onTv, [laptop, tv]), onTv)
  assert.deepEqual(place(onTv, [laptop]), { width: 1536, height: 824 })
  assert.deepEqual(place({ ...onTv, y: 2100 }, [laptop, tv]), { width: 1536, height: 824 })
  assert.deepEqual(place({ x: 0, y: 0, width: 10, height: 10 }, [laptop]), { width: 900, height: 580 })
})

test('zoom goes by steps and stops at the ends', () => {
  assert.equal(nextZoom(1, true), 1.1)
  assert.equal(nextZoom(1, false), 0.9)
  assert.equal(nextZoom(2, true), 2)
  assert.equal(nextZoom(0.5, false), 0.5)
})

test('a download never replaces a file, nor leaves its folder', () => {
  const taken = new Set(['film.srt', 'film (2).srt'].map((name) => join('d', name)))
  const free = (name: string) => basename(freeName(name, 'd', (file) => taken.has(file)))
  assert.equal(free('film.srt'), 'film (3).srt')
  assert.equal(free('other.srt'), 'other.srt')
  assert.equal(freeName('../../.bashrc', 'd', () => false), join('d', 'download'))
  assert.equal(free('..\\..\\evil.exe'), 'evil.exe')
  assert.equal(free('a:b?\n.srt'), 'ab.srt')
  for (const name of ['', '..', '.profile', 'CON', 'nul.txt', 'lpt1']) assert.equal(free(name), 'download', name)
})

test('the keys of a browser, and no others', () => {
  const press = (key: string, held: Partial<Key> = {}) => keyDoes({ type: 'keyDown', key, control: false, shift: false, alt: false, meta: false, ...held })
  assert.equal(press('F5'), 'reload')
  assert.equal(press('R', { control: true, shift: true }), 'reloadAll')
  assert.equal(press('F11'), 'fullScreen')
  assert.equal(press('ArrowLeft', { alt: true }), 'back')
  assert.equal(press('+', { control: true, shift: true }), 'zoomIn')
  assert.equal(press(',', { control: true }), 'settings')
  // The player's own, and AltGr (Ctrl and Alt) for writing.
  for (const key of ['f', 'ArrowLeft', ' ', 'Escape', 'r']) assert.equal(press(key), undefined, key)
  assert.equal(press('q', { control: true, alt: true }), undefined)
  assert.equal(press('c', { control: true }), undefined)
  assert.equal(keyDoes({ type: 'keyUp', key: 'F5', control: false, shift: false, alt: false, meta: false }), undefined)
})

test('English, and German where the system is', () => {
  assert.equal(words('de-AT').connect, 'Verbinden')
  assert.equal(words('en-GB').connect, 'Connect')
  assert.equal(words('fr').connect, 'Connect')
  for (const locale of ['en', 'de']) {
    const t = words(locale)
    for (const problem of [{ is: 'offline' }, { is: 'status', code: 502 }, { is: 'plainHttp', host: 'x' }, { is: 'address', why: 'LOGIN' }] as const) assert.ok(t.problem(problem).every(Boolean))
  }
})
