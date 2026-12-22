import { copyFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { defineConfig, type Plugin } from 'vite'
import { compose, missing, site } from './site.config.ts'
import { fill } from './src/parts.ts'

const here = (path: string) => fileURLToPath(new URL(path, import.meta.url))
const pages = ['index', 'install', 'apps', 'faq', 'credits']

/** The pages are plain HTML; what they share (head, menu, footer, films, commands) is filled in here. */
const parts: Plugin = {
  name: 'site-parts',
  transformIndexHtml: { order: 'pre', handler: (html, { path }) => fill(html, path.replace(/^\//, '').replace(/\.html$/, '') || 'index') },
}

/** Files with a fixed name: the Compose file ("Download" beside "Copy"), the social card, the fonts' licence. */
const namedFiles: Plugin = {
  name: 'site-files',
  configureServer: (server) =>
    void server.middlewares.use((req, res, next) => (site.released && req.url?.split('?')[0] === '/docker-compose.yml' ? res.end(compose) : next())),
  writeBundle({ dir }) {
    // Without a release it would name an image that can't be pulled.
    if (site.released) writeFileSync(`${dir}/docker-compose.yml`, compose)
    // The social card has a fixed address, and the fonts travel with their licence (OFL 1.1).
    copyFileSync(here('art/social.jpg'), `${dir}/social.jpg`)
    copyFileSync(here('node_modules/licht/LICENSE.txt'), `${dir}/fonts-license.txt`)
  },
}

if (missing.length) console.warn(`site: not ready to go public, still missing ${missing.join(', ')}.`)

export default defineConfig({
  // Relative, so the site works at a domain's root, in a folder, or on GitHub Pages.
  base: './',
  plugins: [parts, namedFiles],
  build: {
    target: 'es2022',
    // Fonts and pictures as files: inlined they would be loaded by every page, seen or not.
    assetsInlineLimit: 0,
    modulePreload: { polyfill: false },
    rolldownOptions: { input: Object.fromEntries(pages.map((page) => [page, here(`${page}.html`)])) },
  },
  server: { host: '127.0.0.1', port: 42173, strictPort: true },
  preview: { host: '127.0.0.1', port: 42174, strictPort: true },
})
