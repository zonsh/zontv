// What the first page load costs, gzipped: the entry script, the scripts it preloads, and the
// styles. A static import of something heavy (hls.js, jassub, an SDK API, a component's CSS
// source) into the entry would otherwise pass unnoticed: Vite's own 500 kB warning already fires
// for the lazily loaded hls.js chunk, so nobody reads it. Run after `pnpm --filter web build`.
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { gzipSync } from 'node:zlib'

/** Kilobytes gzipped the first load may take: 367 in late December 2026 (CSS included, the TV layout's too), with a little room. */
const BUDGET_KB = 380

const dist = join(dirname(fileURLToPath(import.meta.url)), '..', 'dist')
const html = readFileSync(join(dist, 'index.html'), 'utf8')

// Every script and stylesheet index.html loads, by its address under dist.
const files = new Set()
for (const tag of html.match(/<(script|link)\b[^>]*>/g) ?? []) {
  const src = /\b(?:src|href)="([^"]+)"/.exec(tag)?.[1]
  const loads = tag.startsWith('<script') ? /type="module"/.test(tag) : /rel="(modulepreload|stylesheet)"/.test(tag)
  if (src && loads && !/^(https?:)?\/\//.test(src)) files.add(src.replace(/^\//, ''))
}
if (!files.size) {
  console.error('size: index.html loads no scripts or styles; is dist/ a build?')
  process.exit(1)
}

let total = 0
for (const file of files) {
  const kb = gzipSync(readFileSync(join(dist, file))).length / 1024
  total += kb
  console.log(`${kb.toFixed(1).padStart(8)} kB  ${file}`)
}
console.log(`${total.toFixed(1).padStart(8)} kB  first load, gzipped (budget ${BUDGET_KB} kB)`)
if (total > BUDGET_KB) {
  console.error(`size: the first load is over its budget by ${(total - BUDGET_KB).toFixed(1)} kB. Load the new weight lazily, or raise BUDGET_KB on purpose.`)
  process.exit(1)
}
