import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

// index.css names, for Tailwind, the sources of each zon/ui component the app uses rather than
// scanning the whole library. A component imported without its line there would show unstyled.
const src = path.resolve(import.meta.dirname, '../src')
const ui = path.resolve(import.meta.dirname, '../node_modules/@zonsh/ui/dist')

const files = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(path.join(dir, e.name)) : /\.tsx?$/.test(e.name) && !e.name.includes('.test.') ? [path.join(dir, e.name)] : []))

/** Which zon/ui component file exports each name. */
function owners(): Map<string, string> {
  const map = new Map<string, string>()
  for (const file of readdirSync(path.join(ui, 'components')).filter((f) => f.endsWith('.js'))) {
    const code = readFileSync(path.join(ui, 'components', file), 'utf8')
    for (const block of code.matchAll(/export \{([^}]+)\}/g))
      for (const part of block[1]!.split(',')) map.set(part.split(' as ').pop()!.trim(), file.slice(0, -3))
    for (const named of code.matchAll(/export (?:function|const) (\w+)/g)) map.set(named[1]!, file.slice(0, -3))
  }
  return map
}

describe('the stylesheet', () => {
  it("names the sources of every zon/ui component the app imports", () => {
    const css = readFileSync(path.join(src, 'index.css'), 'utf8')
    const named = new Set([...css.matchAll(/@zonsh\/ui\/sources\/([\w-]+)\.css/g)].map((m) => m[1]))
    const byName = owners()
    const styled = new Set(readdirSync(path.join(ui, 'sources')))
    const needed = new Set<string>()
    for (const file of files(src))
      for (const block of readFileSync(file, 'utf8').matchAll(/import \{([^}]+)\} from '@zonsh\/ui'/g))
        for (const name of block[1]!.split(',').map((n) => n.replace(/^\s*type\s+/, '').trim()).filter(Boolean)) {
          const owner = byName.get(name)
          if (owner && styled.has(`${owner}.css`)) needed.add(owner)
        }
    expect([...needed].filter((owner) => !named.has(owner))).toEqual([])
  })
})
