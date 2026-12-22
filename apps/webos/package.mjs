// Packs the LG app (an .ipk) into dist/:
//   node package.mjs            asks for ZonTV's address on the TV, at the first start
//   node package.mjs <url>      for one household: opens that address without asking
// Install it on a TV in developer mode with `npx @webos-tools/cli ares-install` (README.md).
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const url = process.argv[2] ? new URL(process.argv[2]).href : ''
const stage = join(here, 'dist', 'app')
rmSync(join(here, 'dist'), { recursive: true, force: true })
mkdirSync(stage, { recursive: true })
for (const file of ['appinfo.json', 'icon.png', 'largeIcon.png', 'splash.png']) cpSync(join(here, file), join(stage, file))
writeFileSync(join(stage, 'index.html'), readFileSync(join(here, 'index.html'), 'utf8').replace('__ZONTV_URL__', () => url))
execFileSync('npx', ['--yes', '-p', '@webos-tools/cli@3.2.6', 'ares-package', stage, '-o', join(here, 'dist')], { stdio: 'inherit' })
console.log(url ? `Opens ${url}` : 'Asks for the address at the first start')
