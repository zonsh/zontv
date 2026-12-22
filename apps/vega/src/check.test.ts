import assert from 'node:assert/strict'
import { createServer, type RequestListener } from 'node:http'
import type { AddressInfo } from 'node:net'
import { after, test } from 'node:test'
import { originOf, originText } from './address.ts'
import { findZonTv } from './check.ts'

const servers: ReturnType<typeof createServer>[] = []
after(() => servers.forEach((s) => (s.closeAllConnections(), s.close())))

async function serve(answer: RequestListener) {
  const server = createServer(answer)
  servers.push(server)
  await new Promise<void>((up) => server.listen(0, '127.0.0.1', up))
  return originOf(`http://127.0.0.1:${(server.address() as AddressInfo).port}`)!
}
const page = (html: string, status = 200): RequestListener => (_, res) => void res.writeHead(status, { 'Content-Type': 'text/html' }).end(html)
const zontv = page('<!doctype html><html><head><meta name="zontv-commit" content="abc1234"><title>zon/tv</title></head></html>')
const gone = originOf('http://127.0.0.1:1')!

test('ZonTV is known by its page', async () => {
  const origin = await serve(zontv)
  assert.deepEqual(await findZonTv([origin]), { zontv: origin })
})

test('another page isn’t ZonTV, Jellyfin is named, an error has its number', async () => {
  const [router, jellyfin, broken] = [await serve(page('<title>Router</title>')), await serve(page('<title>Jellyfin</title>')), await serve(page('', 502))]
  assert.deepEqual(await findZonTv([router]), { why: 'NOT_ZONTV', origin: router })
  assert.deepEqual(await findZonTv([jellyfin]), { why: 'JELLYFIN', origin: jellyfin })
  assert.deepEqual(await findZonTv([broken]), { why: 'STATUS', origin: broken, status: 502 })
})

test('a server that sends on is kept at the address it ends at', async () => {
  const target = await serve(zontv)
  const first = await serve((_, res) => void res.writeHead(302, { Location: `${originText(target)}/` }).end())
  assert.deepEqual(await findZonTv([first]), { zontv: target })
})

test('never from https down to http', async () => {
  const down = (async () => ({ ok: true, status: 200, url: 'http://tv.example.com/', text: async () => '' })) as unknown as typeof fetch
  const origin = originOf('https://tv.example.com')!
  assert.deepEqual(await findZonTv([origin], down), { why: 'REDIRECTS', origin })
})

test('nobody there, or too slow', async () => {
  assert.deepEqual(await findZonTv([gone]), { why: 'UNREACHABLE', origin: gone })
  // Asked both ways, nobody there is said, not that https is missing.
  assert.deepEqual(await findZonTv([gone, { ...gone, scheme: 'https' }]), { why: 'UNREACHABLE', origin: gone })
  const slow = await serve(() => undefined)
  assert.deepEqual(await findZonTv([slow], fetch, 200), { why: 'TIMEOUT', origin: slow })
})

test('the first address that is ZonTV wins, else the answer that says most', async () => {
  const [good, other] = [await serve(zontv), await serve(page('<title>Router</title>'))]
  assert.deepEqual(await findZonTv([other, good]), { zontv: good })
  assert.deepEqual(await findZonTv([other, gone]), { why: 'NOT_ZONTV', origin: other })
})
