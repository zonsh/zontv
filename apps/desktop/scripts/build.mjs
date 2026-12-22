// The app's own few files into build/: the program, the two bridges and the cover page with its
// typefaces. Nothing of node_modules goes along.
import { cpSync, mkdirSync, readFileSync, rmSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'

const here = fileURLToPath(new URL('..', import.meta.url))
const out = join(here, 'build')
rmSync(out, { recursive: true, force: true })
mkdirSync(join(out, 'cover'), { recursive: true })

// What the packages run on is what is built for.
const electron = JSON.parse(readFileSync(join(here, 'package.json'), 'utf8')).devDependencies.electron
const shared = { bundle: true, legalComments: 'none', logLevel: 'warning', external: ['electron'] }

await build({ ...shared, entryPoints: [join(here, 'src/main.ts')], outfile: join(out, 'main.cjs'), platform: 'node', format: 'cjs', target: 'node24' })
// A sandboxed page's bridge has to be one plain script.
await build({
  ...shared,
  entryPoints: { page: join(here, 'src/page-bridge.ts'), cover: join(here, 'src/cover/bridge.ts') },
  outdir: out,
  outExtension: { '.js': '.cjs' },
  entryNames: '[name]-bridge',
  platform: 'browser',
  format: 'cjs',
  target: 'chrome150',
})
await build({ ...shared, entryPoints: [join(here, 'src/cover/cover.ts')], outfile: join(out, 'cover/cover.js'), platform: 'browser', format: 'esm', target: 'chrome150' })

for (const file of ['cover.html', 'cover.css']) cpSync(join(here, 'src/cover', file), join(out, 'cover', file))
const licht = dirname(createRequire(import.meta.url).resolve('licht/package.json'))
for (const face of ['LichtSerif-Light', 'LichtSans-Regular', 'LichtSans-Medium']) cpSync(join(licht, `files/${face}.woff2`), join(out, 'cover', `${face}.woff2`))
cpSync(join(licht, 'LICENSE.txt'), join(out, 'cover', 'Licht-LICENSE.txt'))
cpSync(join(here, 'icons/256x256.png'), join(out, 'icon.png'))
console.log(`build/ for Electron ${electron}`)
