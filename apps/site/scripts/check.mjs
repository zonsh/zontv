// Run by `pnpm build`, on what was built. Refuses a site that isn't ready to go public (site.config.ts),
// except with SITE_PREVIEW=1 (`pnpm build:preview`), which only says so. Then: what the first view of the home page weighs, that no page
// loads anything from elsewhere or links to something that isn't there, that nothing personal is in
// it, and that the Compose file agrees with the repository's.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { compose, missing } from '../site.config.ts'

/** Kilobytes the home page may take before anyone does anything: page, styles, scripts, fonts, one picture, the first cards. */
const BUDGET_KB = 450

const site = join(dirname(fileURLToPath(import.meta.url)), '..')
const dist = join(site, 'dist')
const failed = []
const preview = process.env.SITE_PREVIEW === '1'
const unready = missing.map((what) => `not ready to go public, still missing ${what}`)
const files = readdirSync(dist, { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => join(f.parentPath, f.name))
const kb = (path) => statSync(path).size / 1024

const pages = files.filter((f) => f.endsWith('.html'))
const text = (path) => readFileSync(path, 'utf8')
for (const page of pages) {
  const html = text(page)
  const name = relative(dist, page)
  const ids = new Set([...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]))
  for (const [tag, address] of [...html.matchAll(/<(?:img|script|link|source|iframe|video)\b[^>]*?\s(?:src|href)="(https?:[^"]+)"/g)].map((m) => [m[0], m[1]]))
    if (!tag.includes('rel="canonical"')) failed.push(`${name} loads ${address}`)
  for (const [, address] of html.matchAll(/\s(?:src|href)="([^"]+)"/g)) {
    if (/^(https?:|data:)/.test(address)) continue
    const [path, hash] = address.split('#')
    const target = !path ? page : join(dist, path === './' ? 'index.html' : path)
    if (!existsSync(target)) failed.push(`${name} links to ${address}, which isn't there`)
    else if (hash && !(path ? new Set([...text(target).matchAll(/\sid="([^"]+)"/g)].map((m) => m[1])) : ids).has(hash)) failed.push(`${name} links to ${address}, but that page has no such place`)
  }
  if (!/<title>[^<]+<\/title>/.test(html) || !/name="description" content="[^"]{50,}/.test(html)) failed.push(`${name} has no title or description`)
  if ((html.match(/<h1[\s>]/g) ?? []).length !== 1) failed.push(`${name} should have one h1`)
}
for (const file of files.filter((f) => /\.(css|js)$/.test(f)))
  for (const [, address] of text(file).matchAll(/(?:url\(|import\s*\(?|fetch\()["']?(https?:[^"')]+)/g)) failed.push(`${relative(dist, file)} loads ${address}`)

// Nobody's own domain, folders or addresses; the two at home are the guide's examples.
const personal = /\b[\w-]+\.zon\.sh|\/(?:home|Users)\/\w+|\b100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.\d+\.\d+|\b192\.168\.\d+\.\d+|\b10\.\d+\.\d+\.\d+|\b[\w-]+\.ts\.net\b/g
const examples = ['192.168.1.10', '192.168.1.20']
for (const file of files.filter((f) => /\.(html|css|js|yml|svg)$/.test(f)))
  for (const [found] of text(file).matchAll(personal)) if (!examples.includes(found)) failed.push(`${relative(dist, file)} mentions ${found}`)

// The guide says the LG app asks for the address: packed without one, it must not open somebody's server.
const lg = join(site, '../webos/package.mjs')
if (existsSync(lg) && /argv\[2\]\s*(?:\?\?|\|\|)\s*['"]https?:/.test(text(lg))) unready.push('apps/webos/package.mjs has an address of its own built in')

// The first view: what index.html asks for at once. Pictures further down are lazy.
const home = text(join(dist, 'index.html'))
const first = new Set([join(dist, 'index.html')])
for (const [tag] of home.matchAll(/<(?:link|script|img)\b[^>]*>/g)) {
  const address = /\s(?:src|href)="(\.\/[^"]+)"/.exec(tag)?.[1]
  if (address && !tag.includes('loading="lazy"') && !tag.includes('rel="icon"')) first.add(join(dist, address))
}
for (const css of [...first].filter((f) => f.endsWith('.css'))) for (const [, address] of text(css).matchAll(/url\(["']?([^"')]+\.woff2)/g)) first.add(join(dirname(css), address))
const total = [...first].reduce((sum, f) => sum + kb(f), 0)
for (const f of [...first].sort((a, b) => kb(b) - kb(a)).slice(0, 8)) console.log(`${kb(f).toFixed(1).padStart(8)} kB  ${relative(dist, f)}`)
console.log(`${total.toFixed(1).padStart(8)} kB  the home page's first view, ${first.size} files, before compression (budget ${BUDGET_KB} kB)`)
if (total > BUDGET_KB) failed.push(`the first view is ${(total - BUDGET_KB).toFixed(0)} kB over its budget`)

// The site's short Compose file against the full one at the root of the repository.
const full = ['docker-compose.yml', 'compose.yaml'].map((f) => join(site, '../..', f)).find(existsSync)
if (!full) console.log('check: no Compose file at the root of the repository to compare with')
else {
  const theirs = text(full)
  const ours = compose
  const facts = [/"(\d+:\d+)"/, /^\s*(JELLYFIN\w*):/m, /^\s*- (\w+:\/\w+)$/m]
  for (const fact of facts) {
    const mine = fact.exec(ours)?.[1]
    if (!mine || !theirs.includes(mine)) failed.push(`the site's Compose file has ${mine}, ${relative(join(site, '../..'), full)} doesn't`)
  }
}

for (const why of unready) if (preview) console.warn(`check: ${why}`)
if (!preview) failed.push(...unready)
if (failed.length) {
  for (const why of failed) console.error(`check: ${why}`)
  process.exit(1)
}
console.log(`check: ${pages.length} pages, nothing loaded from elsewhere, every link leads somewhere`)
