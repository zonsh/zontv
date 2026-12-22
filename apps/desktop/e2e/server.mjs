// Stands in for ZonTV: a page the app takes for it, and the films to play.
import { createReadStream, statSync } from 'node:fs'
import { createServer } from 'node:http'
import { createRequire } from 'node:module'
import { extname, join } from 'node:path'

const TYPES = { '.mp4': 'video/mp4', '.webm': 'video/webm', '.m3u8': 'application/vnd.apple.mpegurl', '.m4s': 'video/mp4', '.js': 'text/javascript' }
const PAGE = `<!doctype html><html><head><meta charset="utf-8"><meta name="zontv-commit" content="e2e"><title>A film's title</title>
<style>body{margin:0;background:#010101;color:#f6f6f4;font:16px sans-serif;height:3000px}header{position:fixed;inset:0 0 auto;height:64px;display:flex;align-items:center;justify-content:space-between;padding:0 24px;background:#181818}
#start{margin-left:max(0px,calc(var(--window-controls,0px) - 24px))}#end{margin-right:max(0px,calc(var(--window-controls-end,0px) - 24px))}main{padding:90px 24px}video{width:1000px;background:#000}</style>
<script src="/hls.js"></script></head><body><div id="root"><header><b id="start">ZonTV</b><button id="end">Me</button></header>
<main><a id="away" href="https://example.com/film">away</a> <a id="window" target="_blank" href="https://example.com/new">new window</a> <a id="odd" href="ms-settings:about">odd</a> <a id="here" href="/two">here</a> <a id="file" href="/film.srt" download>file</a> <input id="field"></main></div></body></html>`

export async function serve(media, port = 0) {
  const state = { status: 200, asked: [] }
  const hls = media && createRequire(new URL('../../web/package.json', import.meta.url)).resolve('hls.js/dist/hls.min.js')
  const server = createServer((req, res) => {
    const { pathname } = new URL(req.url, 'http://x')
    state.asked.push(req.url)
    if (state.status !== 200) return void res.writeHead(state.status, { 'Content-Type': 'text/html' }).end('<h1>Bad gateway</h1>')
    if (pathname === '/away') return void res.writeHead(302, { Location: 'https://example.com/redirected' }).end()
    if (pathname === '/film.srt') return void res.writeHead(200, { 'Content-Disposition': 'attachment; filename="film.srt"' }).end('1')
    const file = pathname === '/hls.js' ? hls : media && pathname.startsWith('/media/') && !pathname.includes('..') ? join(media, pathname.slice(7)) : undefined
    if (!file) return void res.writeHead(200, { 'Content-Type': 'text/html' }).end(PAGE)
    const { size } = (file && statSync(file, { throwIfNoEntry: false })) || {}
    if (size === undefined) return void res.writeHead(404).end()
    const [, from, to] = /bytes=(\d+)-(\d*)/.exec(req.headers.range ?? '') ?? []
    const [start, end] = [Number(from ?? 0), to ? Number(to) : size - 1]
    res.writeHead(from ? 206 : 200, { 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream', 'Accept-Ranges': 'bytes', 'Content-Length': end - start + 1, ...(from && { 'Content-Range': `bytes ${start}-${end}/${size}` }) })
    createReadStream(file, { start, end }).pipe(res)
  })
  await new Promise((up) => server.listen(port, '127.0.0.1', up))
  const url = `http://127.0.0.1:${server.address().port}`
  return Object.assign(state, { url, port: server.address().port, stop: () => new Promise((done) => (server.close(done), server.closeAllConnections())) })
}
