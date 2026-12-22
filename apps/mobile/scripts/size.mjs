// What the app's JavaScript weighs, per platform: the Hermes bytecode every cold start loads. A
// heavy import (a whole SDK API barrel, a second copy of a library through ui-native's file:
// dependency, a JSON locale) would otherwise pass unnoticed, as on the web (its scripts/size.mjs).
// Run after `pnpm bundle:check`; the export's folder is the argument (dist by default).
import { readdirSync, statSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

/**
 * Megabytes (a million bytes) each platform's bundle may take: 6.9 in December 2026, with a
 * little room. Raised on purpose, not to let a heavy import pass.
 */
const BUDGET_MB = 7.1

const out = resolve(process.argv[2] ?? join(dirname(fileURLToPath(import.meta.url)), '..', 'dist'))
const PLATFORMS = ['android', 'ios']

let over = false
for (const platform of PLATFORMS) {
  const folder = join(out, '_expo', 'static', 'js', platform)
  let files
  try {
    files = readdirSync(folder).filter((name) => name.endsWith('.hbc'))
  } catch {
    files = []
  }
  if (!files.length) {
    console.error(`size: no ${platform} bundle in ${folder}; is ${out} an export (pnpm bundle:check)?`)
    process.exit(1)
  }
  const mb = files.reduce((sum, name) => sum + statSync(join(folder, name)).size, 0) / 1_000_000
  console.log(`${mb.toFixed(2).padStart(8)} MB  ${platform} (budget ${BUDGET_MB} MB)`)
  if (mb > BUDGET_MB) {
    console.error(`size: the ${platform} bundle is over its budget by ${(mb - BUDGET_MB).toFixed(2)} MB. Find the heavy import, or raise BUDGET_MB on purpose.`)
    over = true
  }
}
if (over) process.exit(1)
