import assert from 'node:assert/strict'
import { test } from 'node:test'
import vm from 'node:vm'
import { originOf } from './address.ts'
import { backScript, bridgeScript, hear, hiddenScript, mayLoad, newKey } from './bridge.ts'

const origin = originOf('http://nas:3019')!
const key = newKey()

/** A page as far as the scripts see it: at an address, in a frame or not, taking Back or not. */
function page(at: string, { framed = false, takes = true } = {}) {
  const sent: string[] = []
  const window: Record<string, unknown> = { ReactNativeWebView: { postMessage: (m: string) => sent.push(m) } }
  window.top = framed ? {} : window
  const pressed: string[] = []
  const paused: number[] = []
  const body = { dispatchEvent: (e: { key: string }) => (pressed.push(e.key), !takes) }
  const document = { activeElement: null, body, querySelectorAll: () => [{ pause: () => paused.push(1) }] }
  class KeyboardEvent {
    key: string
    constructor(_: string, init: { key: string }) {
      this.key = init.key
    }
  }
  const run = (script: string) => vm.runInNewContext(script, { window, document, KeyboardEvent, location: { origin: new URL(at).origin, href: at } })
  return { run, window, pressed, paused, heard: () => sent.map((m) => hear(m, key)) }
}

test('the page says its words, and only the server’s own page can', () => {
  const own = page('http://nas:3019/')
  own.run(bridgeScript(origin, key))
  const app = own.window.zontvApp as { postMessage: (word: string) => void }
  app.postMessage('leave')
  app.postMessage('format the disk')
  assert.deepEqual(own.heard(), [{ word: 'leave' }, undefined])
  for (const other of [page('http://elsewhere/'), page('http://nas:3019/', { framed: true })]) {
    other.run(bridgeScript(origin, key))
    assert.equal(other.window.zontvApp, undefined)
  }
})

test('Back is pressed on the page, which says whether it took it', () => {
  for (const takes of [true, false]) {
    const own = page('http://nas:3019/title/1', { takes })
    own.run(backScript(origin, key))
    assert.deepEqual(own.pressed, ['GoBack'])
    assert.deepEqual(own.heard(), [{ back: takes }])
  }
})

test('in the background everything pauses, and the page says where it is', () => {
  const own = page('http://nas:3019/watch/1')
  own.run(hiddenScript(origin, key))
  assert.equal(own.paused.length, 1)
  assert.deepEqual(own.heard(), [{ at: 'http://nas:3019/watch/1' }])
})

test('a message without the page’s key is nobody’s', () => {
  for (const data of ['', 'null', '7', '{"word":"leave"}', '{"key":"x","word":"leave"}']) assert.equal(hear(data, key), undefined)
  assert.notEqual(newKey(), newKey())
  assert.ok(newKey().length > 20)
})

test('nothing but the server and a trailer’s frame is loaded', () => {
  assert.ok(mayLoad(true, 'http://nas:3019/'))
  assert.ok(mayLoad(false, 'https://www.youtube-nocookie.com/embed/x?autoplay=1'))
  for (const url of ['https://example.com/', 'https://www.youtube-nocookie.com.example.com/embed/x', 'intent://x', 'file:///data/x']) assert.ok(!mayLoad(false, url), url)
})
