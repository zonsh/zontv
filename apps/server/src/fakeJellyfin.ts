import { randomBytes } from 'node:crypto'
import { createServer, type IncomingMessage } from 'node:http'
import type { AddressInfo } from 'node:net'

/** For the tests: as much of Jellyfin as signing in needs, and what repeats the key it was asked with. */

interface FakeUser {
  Id: string
  Name: string
  password: string
  admin?: boolean
  /** Titles this one isn't shown. */
  hidden?: string[]
}

export const FILM = 'f'.repeat(32)
export const ADULT = 'a'.repeat(32)

export async function fakeJellyfin(users: FakeUser[]) {
  const tokens = new Map<string, FakeUser>()
  const prefs = new Map<string, unknown>()
  const seen: { method: string; url: string; headers: IncomingMessage['headers'] }[] = []
  const state = { down: false, prefsDown: false, homeOnly: new Set<string>() }
  const dto = (u: FakeUser) => ({ Id: u.Id, Name: u.Name, PrimaryImageTag: `picture-${u.Name}`, Policy: { IsAdministrator: !!u.admin } })
  const signIn = (u: FakeUser) => {
    const AccessToken = randomBytes(16).toString('hex')
    tokens.set(AccessToken, u)
    return { AccessToken, User: dto(u), ServerId: 's' }
  }
  const server = createServer((req, res) => {
    void (async () => {
      const url = new URL(req.url ?? '/', 'http://x')
      seen.push({ method: req.method ?? '', url: req.url ?? '', headers: { ...req.headers } })
      let body = ''
      for await (const chunk of req) body += String(chunk)
      const send = (status: number, value?: unknown, type = 'application/json') => {
        res.writeHead(status, value === undefined ? {} : { 'Content-Type': type })
        res.end(value === undefined ? undefined : typeof value === 'string' ? value : JSON.stringify(value))
      }
      if (state.down) return void req.socket.destroy()
      const token = /Token="([^"]+)"/.exec(String(req.headers.authorization ?? ''))?.[1] ?? [...url.searchParams].find(([name]) => /^api_?key$/i.test(name))?.[1] ?? ''
      const path = url.pathname.toLowerCase().replace(/(.)\/$/, '$1')
      if (path === '/system/info/public') return send(200, { Id: 's', Version: '10.11.0' })
      if (path === '/users/authenticatebyname') {
        const asked = JSON.parse(body) as { Username: string; Pw: string }
        const user = users.find((u) => u.Name === asked.Username && u.password === asked.Pw)
        if (user && state.homeOnly.has(user.Name) && req.headers['x-forwarded-for']) return send(403)
        return user ? send(200, signIn(user)) : send(401)
      }
      if (path === '/users/authenticatewithquickconnect') return (JSON.parse(body) as { Secret: string }).Secret === 'approved' ? send(200, signIn(users[0]!)) : send(401)
      // As Jellyfin's: anyone's who names the title.
      if (path.startsWith('/videos/') && path.endsWith('/stream')) return send(200, 'film', 'video/mp4')
      const user = tokens.get(token)
      if (!user) return send(401)
      if (state.homeOnly.has(user.Name) && req.headers['x-forwarded-for']) return send(403)
      if (path === '/users/me') return send(200, dto(user))
      if (path === '/sessions/logout') return (tokens.delete(token), send(204))
      if (path === '/displaypreferences/zontv') {
        if (state.prefsDown) return send(500)
        if (url.searchParams.get('userId') !== user.Id) return send(403)
        if (req.method === 'POST') return (prefs.set(user.Id, JSON.parse(body)), send(204))
        return send(200, prefs.get(user.Id) ?? { Id: 'zontv', CustomPrefs: {} })
      }
      const item = /^\/items\/([0-9a-f]{32})(\/playbackinfo)?$/.exec(path)
      if (item) {
        if (user.hidden?.includes(item[1]!)) return send(404)
        return item[2] ? send(200, { MediaSources: [{ TranscodingUrl: `/videos/x/master.m3u8?ApiKey=${token}` }] }) : send(200, { Id: item[1], Name: 'Über', for: user.Name })
      }
      if (path.endsWith('.m3u8')) return send(200, `#EXTM3U\nmain.m3u8?ApiKey=${token}\n`, 'application/x-mpegURL')
      if (path === '/moved') return (res.writeHead(302, { Location: `/elsewhere?api_key=${token}` }), void res.end())
      if (path === '/film.mkv') return send(200, `film ${token}`, 'video/x-matroska')
      if (path === '/auth/keys') return send(200, { Items: [{ AccessToken: 'everything' }] })
      send(404)
    })().catch(() => res.destroy())
  })
  await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok))
  return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, tokens, prefs, seen, state, stop: () => (server.closeAllConnections(), server.close()) }
}
