import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createServer, type RequestListener } from 'node:http'
import type { AddressInfo } from 'node:net'
import { after, test } from 'node:test'
import { readAddress } from '../../vega/src/address.ts'
import { findServer, originLabel, originOf, originText, problemOf } from '../src/server.ts'

const servers: ReturnType<typeof createServer>[] = []
after(() => servers.forEach((s) => (s.closeAllConnections(), s.close())))
async function serve(answer: RequestListener) {
  const server = createServer(answer)
  servers.push(server)
  await new Promise<void>((up) => server.listen(0, '127.0.0.1', up))
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`
}
const page = (html: string, status = 200): RequestListener => (_, res) => void res.writeHead(status, { 'Content-Type': 'text/html' }).end(html)
const ZONTV = '<!doctype html><head><meta name="zontv-commit" content="abc1234"><title>ZonTV</title></head>'
const NOBODY = 'http://127.0.0.1:1'

/** A network that answers by address; anywhere else no such name is known. */
const pretend = (answers: Record<string, { body?: string; status?: number; url?: string } | Error>, asked: string[] = []) =>
  (async (url: string) => {
    asked.push(url)
    const answer = answers[url] ?? new Error('net::ERR_NAME_NOT_RESOLVED')
    if (answer instanceof Error) throw answer
    const response = new Response(answer.body ?? '', { status: answer.status ?? 200 })
    Object.defineProperty(response, 'url', { value: answer.url ?? url })
    return response
  }) as unknown as typeof fetch

test('asks the addresses the other shells ask, in their order', async () => {
  // One list for all: apps/androidtv's and apps/vega's tests read it too.
  const cases = readFileSync(new URL('../../androidtv/app/src/test/resources/addresses.txt', import.meta.url), 'utf8')
    .split('\n')
    .filter((line) => line.trim() && !line.startsWith('#'))
    .map((line) => line.split(' -> ') as [string, string])
  assert.ok(cases.length > 30)
  for (const [typed, expected] of cases) {
    const asked: string[] = []
    const found = await findServer(typed, pretend({}, asked))
    if (expected.startsWith('!')) {
      assert.deepEqual([found, asked], [{ problem: { is: 'address', why: expected.slice(1) } }, []], typed)
      continue
    }
    const read = readAddress(typed)
    assert.equal(typeof read !== 'string' && read.map(originText).join(' '), expected, typed)
    // Plain http to the internet is never even asked, as on the Mac.
    const plain = 'problem' in found && found.problem.is === 'plainHttp'
    assert.equal(asked.map((url) => url.slice(0, -1)).join(' '), plain ? '' : expected, typed)
    assert.equal(plain, typed === 'http://tv.example.com', typed)
  }
})

test('plain http is for home and a tailnet', async () => {
  const at = (url: string) => findServer(url, pretend({ [`${url}/`]: { body: ZONTV } }))
  for (const url of ['http://nas:3019', 'http://192.168.1.20', 'http://nas.tail1234.ts.net:3019', 'http://100.100.1.2']) assert.deepEqual(await at(url), { server: originOf(url) }, url)
  assert.deepEqual(await at('http://203.0.113.7:3019'), { problem: { is: 'plainHttp', host: '203.0.113.7' } })
})

test('ZonTV is known by its page, and what isn’t is named', async () => {
  const zontv = await serve(page(ZONTV))
  assert.deepEqual(await findServer(zontv, fetch), { server: originOf(zontv) })
  assert.deepEqual(await findServer(await serve(page('<title>Router</title>')), fetch), { problem: { is: 'somethingElse' } })
  assert.deepEqual(await findServer(await serve(page('<title>Jellyfin</title>')), fetch), { problem: { is: 'jellyfin' } })
  assert.deepEqual(await findServer(await serve(page('', 502)), fetch), { problem: { is: 'status', code: 502 } })
  assert.deepEqual(await findServer(NOBODY, fetch), { problem: { is: 'noAnswer', host: '127.0.0.1' } })
  assert.deepEqual(await findServer(await serve(() => undefined), fetch, 150), { problem: { is: 'noAnswer', host: '127.0.0.1' } })
})

test('a page without an end is given up', async () => {
  const endless = await serve((_, res) => {
    res.writeHead(200, { 'Content-Type': 'text/html' })
    const more = () => { while (!res.destroyed && res.write('x'.repeat(65536)));  }
    res.on('drain', more)
    more()
  })
  assert.deepEqual(await findServer(endless, fetch), { problem: { is: 'somethingElse' } })
})

test('a redirect is followed to where ZonTV is, never from https down to http', async () => {
  const target = await serve(page(ZONTV))
  const first = await serve((_, res) => void res.writeHead(302, { Location: `${target}/` }).end())
  assert.deepEqual(await findServer(first, fetch), { server: originOf(target) })
  const down = pretend({ 'https://tv.example.com/': { body: ZONTV, url: 'http://tv.example.com/' } })
  assert.deepEqual(await findServer('tv.example.com', down), { problem: { is: 'plainHttp', host: 'tv.example.com' } })
})

test('of two addresses, the trouble of the one that answered is told', async () => {
  const net = pretend({ 'http://nas:3019/': new Error('net::ERR_CONNECTION_REFUSED'), 'https://nas:3019/': { status: 502 } })
  assert.deepEqual(await findServer('nas:3019', net), { problem: { is: 'status', code: 502 } })
})

test('Chromium’s errors in the app’s terms', () => {
  const is = (name: string) => problemOf(new Error(`net::${name}`), 'nas').is
  assert.equal(is('ERR_INTERNET_DISCONNECTED'), 'offline')
  assert.equal(is('ERR_NAME_NOT_RESOLVED'), 'unknownHost')
  assert.equal(is('ERR_CERT_AUTHORITY_INVALID'), 'certificate')
  assert.equal(is('ERR_CONNECTION_REFUSED'), 'noAnswer')
  assert.equal(problemOf('ERR_CERT_DATE_INVALID', 'nas').is, 'certificate')
})

test('an address is shown as people write it', () => {
  assert.equal(originLabel(originOf('https://tv.example.com/')!), 'tv.example.com')
  assert.equal(originLabel(originOf('http://nas:3019/')!), 'http://nas:3019')
})
