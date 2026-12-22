import postcss from 'postcss'
import { describe, expect, it } from 'vitest'
import { oldStyles, parts } from '../old/styles.ts'

const THEME = ':root{--foreground:oklch(20% 0 0)}.dark,.theme-dark{--foreground:oklch(100% 0 0)}'
const old = async (css: string) => (await postcss(oldStyles()).process(css, { from: undefined })).css.replace(/\s+/g, ' ')

describe('the styles for older TVs', () => {
  it('works out colours mixed from the dark theme', async () => {
    expect(await old(`${THEME}.a{color:color-mix(in oklab, var(--foreground) 50%, transparent)}`)).toContain('color:rgba(255, 255, 255, 0.5)')
  })

  it('keeps the plain colour where the mixed one depends on the element', async () => {
    const css = await old(`${THEME}.t{--tone:red}.t{color:red}@supports (color: color-mix(in lab, red, red)){.t{color:color-mix(in oklab, var(--tone) 50%, blue)}}`)
    expect(css).toContain('color:red')
    expect(css).not.toContain('color-mix')
  })

  it('makes one transform of scale, translate and rotate', async () => {
    const css = await old('.a{scale:1.18}.b{translate:-50% 0;transition:scale 1s, opacity 1s}@keyframes k{from{scale:95%}}')
    expect(css).toContain('--old-scale:scale(1.18)')
    expect(css).toContain('--old-translate:translate(-50%, 0)')
    expect(css).toContain('transition:transform 1s, opacity 1s')
    expect(css).toContain('from{transform:scale(0.95)}')
  })

  it('leaves no layers, and keeps their order', async () => {
    const css = await old('@layer base, utilities;@layer utilities{.a{color:red}}@layer base{#a.b{color:blue}}')
    expect(css).not.toContain('@layer')
    expect(css).toMatch(/\.a(:not\(#\\#\)){2,}/)
  })

  it('asks for :has() by the attribute shims.ts sets, or not at all', async () => {
    const css = await old('html.tv :has(> [data-slot="menu-content"][role="menu"]){top:auto}.x:has(.y){top:0}.z:is(:focus, :has(.y)){left:0}')
    expect(css).toContain('html.tv [data-has~="0"]')
    expect(css).not.toContain('.x')
    expect(css).toContain('.z:focus')
    expect(css).not.toContain(':has(')
  })

  it('asks the screen where a container would be asked', async () => {
    expect(await old('@container video (min-width: 28rem){.a{display:flex}}')).toContain('@media (min-width: 28rem)')
    expect(await old('@container style(--x: y){.a{display:flex}}')).not.toContain('.a')
  })

  it('names sides left to right', async () => {
    const css = await old('.a{inset-inline-end:3px;padding-inline:1px 2px;border-start-end-radius:4px}')
    expect(css).toContain('right:3px')
    expect(css).toContain('padding-left:1px;padding-right:2px')
    expect(css).toContain('border-top-right-radius:4px')
  })

  it("splits outside brackets and escaped names only", () => {
    expect(parts(String.raw`.a\,b:is(c, d), e`, ',')).toEqual([String.raw`.a\,b:is(c, d)`, 'e'])
  })
})
