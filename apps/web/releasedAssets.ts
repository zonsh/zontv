import { createReadStream, statSync } from 'node:fs'
import { brotliCompressSync, constants, gzipSync } from 'node:zlib'
import { readdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import type { Plugin } from 'vite'

const TYPES: Record<string, string> = {
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.wasm': 'application/wasm',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.json': 'application/json',
}

/** What gains from compressing: fonts and pictures already are. */
const COMPRESSIBLE = /\.(js|css|wasm|svg|json)$/

/**
 * Each built asset beside its brotli and gzip copies (`x.js.br`, `x.js.gz`), made once at release
 * at the strongest setting rather than on every request at the fastest.
 */
async function precompress(dir: string): Promise<void> {
  const files = await readdir(dir, { recursive: true })
  await Promise.all(
    files
      .filter((file) => COMPRESSIBLE.test(file))
      .map(async (file) => {
        const full = path.join(dir, file)
        const data = await readFile(full)
        await writeFile(`${full}.br`, brotliCompressSync(data, { params: { [constants.BROTLI_PARAM_QUALITY]: data.length > 1_000_000 ? 9 : 11, [constants.BROTLI_PARAM_SIZE_HINT]: data.length } }))
        await writeFile(`${full}.gz`, gzipSync(data, { level: 9 }))
      }),
  )
}

/**
 * The released server's hashed assets (/assets/*): kept by browsers for a year without asking
 * again (a new build names its files anew, and index.html, which says which, is always asked
 * for), and sent as the brotli or gzip copy the release made where the browser takes one.
 */
export function releasedAssets(): Plugin {
  let built = ''
  return {
    name: 'zontv:released-assets',
    configResolved(config) {
      if (config.command === 'build') built = path.resolve(config.root, config.build.outDir, config.build.assetsDir)
    },
    // After a build: the compressed copies the released server sends.
    async closeBundle() {
      if (built) await precompress(built)
    },
    configurePreviewServer(server) {
      const root = path.resolve(server.config.root, server.config.build.outDir)
      server.middlewares.use((req, res, next) => {
        const url = req.url?.split('?')[0] ?? ''
        if ((req.method !== 'GET' && req.method !== 'HEAD') || !url.startsWith('/assets/')) return next()
        const file = path.join(root, decodeURIComponent(url))
        if (!file.startsWith(path.join(root, 'assets') + path.sep)) return next()
        const accepts = String(req.headers['accept-encoding'] ?? '')
        const sized = (name: string) => {
          try {
            const stat = statSync(name)
            return stat.isFile() ? stat.size : undefined
          } catch {
            return undefined
          }
        }
        if (sized(file) === undefined) return next()
        const encoded = (['br', 'gzip'] as const)
          .map((encoding) => ({ encoding, name: `${file}.${encoding === 'br' ? 'br' : 'gz'}` }))
          .find(({ encoding, name }) => accepts.includes(encoding) && sized(name) !== undefined)
        const sent = encoded?.name ?? file
        res.setHeader('Content-Type', TYPES[path.extname(file)] ?? 'application/octet-stream')
        res.setHeader('Cache-Control', 'public, max-age=31536000, immutable')
        res.setHeader('Content-Length', String(sized(sent)))
        if (COMPRESSIBLE.test(file)) res.setHeader('Vary', 'Accept-Encoding')
        if (encoded) res.setHeader('Content-Encoding', encoded.encoding)
        if (req.method === 'HEAD') return res.end()
        createReadStream(sent).pipe(res)
      })
    },
  }
}
