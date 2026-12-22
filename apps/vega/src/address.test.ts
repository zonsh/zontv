import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { holds, originOf, originText, readAddress, startAddress } from './address.ts'

const origin = originOf('https://tv.example.com/')!

test('reads what is typed as the Android app does', () => {
  // One list for both apps: apps/androidtv's tests read it too.
  const file = new URL('../../androidtv/app/src/test/resources/addresses.txt', import.meta.url).pathname
  const cases = readFileSync(file, 'utf8').split('\n').filter((line) => line.trim() && !line.startsWith('#'))
  assert.ok(cases.length > 30)
  for (const line of cases) {
    const [input = '', expected] = line.split(' -> ')
    const read = readAddress(input)
    assert.equal(typeof read === 'string' ? `!${read}` : read.map(originText).join(' '), expected, input)
  }
  assert.equal(readAddress('   '), 'EMPTY')
})

test('writes names with other letters as browsers do', () => {
  for (const name of ['müller.example', 'bücher-tv.example', '日本.example', 'пример.example', 'fußball-ä-ö.example']) {
    assert.deepEqual(readAddress(name), [originOf(new URL(`https://${name}`).href)], name)
  }
})

test('an origin holds its own pages only', () => {
  for (const url of ['https://tv.example.com', 'https://tv.example.com/title/1?x=y', 'https://TV.example.com:443/', 'https://tv.example.com?q=a b|c']) assert.ok(holds(origin, url), url)
  for (const url of [
    'http://tv.example.com/',
    'https://tv.example.com:8443/',
    'https://tv.example.com.evil.example/',
    'https://tv.example.com@evil.example/',
    'https://tv.example.com:443@evil.example/',
    'https://evil.example/https://tv.example.com/',
    'https://evil.example\\tv.example.com/',
    'intent://tv.example.com/',
    'javascript:alert(1)',
    'about:blank',
  ]) assert.ok(!holds(origin, url), url)
})

test('opens as the TV app, on the page it was left on', () => {
  const nas = originOf('http://nas:3019')!
  assert.equal(startAddress(nas), 'http://nas:3019/?tv=1&app=vega')
  assert.equal(startAddress(nas, 'http://nas:3019'), 'http://nas:3019/?tv=1&app=vega')
  assert.equal(startAddress(nas, 'http://nas:3019/title/1?tv=1&type=movie&app=webos#x'), 'http://nas:3019/title/1?type=movie&tv=1&app=vega')
  assert.equal(startAddress(nas, 'http://elsewhere/title/1'), 'http://nas:3019/?tv=1&app=vega')
})
