import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import compat from 'core-js-compat'
import { build, type Plugin, type Rolldown, type UserConfig } from 'vite'
import { oldStyles } from './styles.ts'

/** The oldest engine the second build is made for: Samsung's TVs of 2022. LG's of 2022 have 87. */
const OLDEST = 'chrome85'

const START = fileURLToPath(new URL('./start.js', import.meta.url))
const ENTRY = fileURLToPath(new URL('../src/old/main.ts', import.meta.url))

/** What JavaScript itself has gained since, as core-js has it. */
function core(): Plugin {
  const id = '\0virtual:zontv-old-core'
  return {
    name: 'zontv-old-core',
    resolveId: (source) => (source === id.slice(1) ? id : undefined),
    load(asked) {
      if (asked !== id) return
      const { list } = compat({ targets: { chrome: OLDEST.slice(6) }, modules: ['core-js/es', 'core-js/web/structured-clone', 'core-js/web/dom-exception'] })
      return list.map((name) => `import 'core-js/modules/${name}.js'`).join('\n')
    },
  }
}

/**
 * ZonTV for the browsers of older TVs (LG's webOS 22 to 24, Samsung's of 2022 to 2024, a Fire TV not up to date): the whole
 * app built once more, in JavaScript and styles those know. The build everyone else gets stays as
 * it is; index.html asks one question before anything loads: can the browser mix colours (Chromium
 * 111, what Tailwind 4 and zon/ui are made for) and mask pictures by the property's own name (120,
 * without which the artwork doesn't fade out)? Only one that can't fetches start.js, which puts the
 * older build in the page.
 *
 * `shared` is what both builds have in common. While developing there is no second build.
 */
export function oldEngines(shared: () => UserConfig): Plugin {
  let made: Promise<{ files: Map<string, string | Uint8Array>; start: string }>

  async function make() {
    const config = shared()
    const result = (await build({
      ...config,
      configFile: false,
      logLevel: 'warn',
      plugins: [core(), ...(config.plugins ?? [])],
      css: { postcss: { plugins: oldStyles() } },
      build: {
        write: false,
        copyPublicDir: false,
        target: OLDEST,
        cssTarget: OLDEST,
        rolldownOptions: {
          input: { main: ENTRY },
          output: { entryFileNames: 'assets/old-[name]-[hash].js', chunkFileNames: 'assets/old-[name]-[hash].js' },
        },
      },
    })) as Rolldown.RolldownOutput
    const script = result.output.find((f) => f.type === 'chunk' && f.isEntry)
    const styles = result.output.filter((f) => f.type === 'asset' && f.fileName.endsWith('.css'))
    if (!script || styles.length !== 1) throw new Error(`old engines: expected one script and one stylesheet, got ${styles.length} stylesheets`)
    const files = new Map(result.output.filter((f) => f !== styles[0]).map((f) => [f.fileName, f.type === 'chunk' ? f.code : f.source]))
    const add = (name: string, extension: string, source: string) => {
      const file = `${name}-${createHash('sha256').update(source).digest('base64url').slice(0, 8)}.${extension}`
      files.set(`assets/${file}`, source)
      return file
    }
    // `var(--x,)`, nothing where --x isn't set: Chromium took that only with a space in it for long,
    // and the last step before this one takes every spare space out.
    const css = add('old', 'css', String((styles[0] as Rolldown.OutputAsset).source).replace(/(var\(--[\w-]+,)\)/g, '$1 )'))
    const start = add('old-start', 'js', readFileSync(START, 'utf8').replace(/^\/\/.*\n/gm, '').replace('STYLES', css).replace('SCRIPT', script.fileName.replace(/^assets\//, '')))
    return { files, start }
  }

  return {
    name: 'zontv-old-engines',
    apply: 'build',
    buildStart() {
      made = make()
      // Said here: what fails after it hides it.
      made.catch((error) => this.warn(error instanceof Error ? (error.stack ?? error.message) : String(error)))
    },
    transformIndexHtml: {
      order: 'post',
      async handler(html) {
        const { start } = await made
        // Before the first thing the page loads, or an old browser would fetch both builds.
        const at = html.search(/<(script|link rel="(modulepreload|stylesheet)")/)
        const ask = `<script>window.CSS&&CSS.supports&&CSS.supports("(color:color-mix(in srgb,red,red)) and (mask-image:none)")||document.write('<script src="/assets/${start}"><\\/script>')</script>\n    `
        return html.slice(0, at) + ask + html.slice(at)
      },
    },
    async generateBundle(_, bundle) {
      // Fonts, pictures and workers are often the very same files: once is enough.
      for (const [fileName, source] of (await made).files) if (!bundle[fileName]) this.emitFile({ type: 'asset', fileName, source })
    },
  }
}
