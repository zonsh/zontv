// Bundles what an install runs into dist/zontv at the repository's root: the server and the
// nightly jobs as one file each (no node_modules, no build step where it runs), the built web app
// beside them, and the licences of everything inside. The Docker image is this folder.
import { execFileSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'

const root = fileURLToPath(new URL('../../', import.meta.url))
const out = join(root, 'dist/zontv')
const web = join(root, 'apps/web/dist')
if (!existsSync(join(web, 'index.html'))) {
  console.error('The web app is not built yet: pnpm --filter web build')
  process.exit(1)
}
rmSync(out, { recursive: true, force: true })
mkdirSync(out, { recursive: true })

await build({
  entryPoints: {
    main: join(root, 'apps/server/src/main.ts'),
    discover: join(root, 'apps/discover/discover.mjs'),
    previews: join(root, 'apps/previews/previews.mjs'),
  },
  outdir: out,
  outExtension: { '.js': '.mjs' },
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node22',
  // Some packages still load node's own modules with require, which an ES module doesn't have.
  banner: { js: "import { createRequire as zontvRequire } from 'node:module'; const require = zontvRequire(import.meta.url);" },
  legalComments: 'none',
  logLevel: 'warning',
})
cpSync(web, join(out, 'web'), { recursive: true })
cpSync(join(root, 'LICENSE'), join(out, 'LICENSE'))

/** Every package the two bundles may hold, with the licence text it came with. */
function licences() {
  const byLicence = JSON.parse(execFileSync('pnpm', ['licenses', 'list', '--prod', '--json', '--filter', 'web', '--filter', '@zontv/server'], { cwd: root, encoding: 'utf8', maxBuffer: 1 << 26 }))
  // Installed with jassub, but replaced in the build (apps/web/vite.config.ts).
  const packages = Object.values(byLicence).flat().filter((p) => p.name !== 'rvfc-polyfill').sort((a, b) => a.name.localeCompare(b.name))
  return packages.map((p) => {
    const texts = p.paths.slice(0, 1).flatMap((dir) =>
      readdirSync(dir)
        .filter((file) => /^(licen[cs]e|copying|notice)/i.test(file))
        .map((file) => readFileSync(join(dir, file), 'utf8').trim()),
    )
    return [`${p.name} ${p.versions.join(', ')}: ${p.license}`, p.homepage ?? '', ...texts].filter(Boolean).join('\n\n')
  })
}
writeFileSync(join(out, 'THIRD-PARTY-LICENSES.txt'), ['ZonTV is MPL-2.0 (LICENSE). It contains these packages, each under its own licence:', ...licences()].join(`\n\n${'='.repeat(80)}\n\n`) + '\n')
console.log(`Built ${out}`)
