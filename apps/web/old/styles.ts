import cascadeLayers from '@csstools/postcss-cascade-layers'
import isPseudoClass from '@csstools/postcss-is-pseudo-class'
import { color, serializeRGB } from '@csstools/css-color-parser'
import { parseComponentValue } from '@csstools/css-parser-algorithms'
import { tokenize } from '@csstools/css-tokenizer'
import type { AcceptedPlugin, AtRule, ChildNode, Container, Declaration, Plugin, Root, Rule } from 'postcss'
import focusVisible from 'postcss-focus-visible'
import selectorNot from 'postcss-selector-not'
import { WATCHED } from '../src/old/watched.ts'

/**
 * The app's styles for the browsers of older TVs (index.ts): the finished stylesheet, as Tailwind
 * made it, said again in what Chromium knew years ago. PostCSS and Lightning CSS (Vite's own
 * step after this one) do what they can do on a stylesheet alone: cascade layers, `:is()`,
 * prefixes, media ranges, logical shorthands. What needs to know more is here:
 *
 * - ZonTV is always dark, so the theme's colours are known now, and every `color-mix()` and
 *   `oklch()` made of them can be worked out here rather than on the TV.
 * - `scale`, `translate` and `rotate` on their own (Chromium 104) become one `transform` made of
 *   variables, so that two rules, each with its part, still add up.
 * - Container queries (105) ask the screen instead: on a TV, what asks is as wide as it.
 * - `:has()` (105) becomes an attribute that shims.ts sets, for the few places where a TV needs it.
 */
export function oldStyles(): AcceptedPlugin[] {
  return [known(), colours(), selectors(), units(), transforms(), isPseudoClass({ preserve: false }), selectorNot(), focusVisible({ replaceWith: '[data-focus-visible-added]', disablePolyfillReadyClass: true }), cascadeLayers(), sourced()]
}

/** Vite asks of every rule which file it is from; those made here are from the stylesheet itself. */
function sourced(): Plugin {
  return { postcssPlugin: 'zontv-old-sourced', OnceExit: (root) => void root.walk((node) => void (node.source ??= root.source)) }
}

/** Puts what is inside an at-rule in its place. */
function unwrap(rule: AtRule) {
  if (rule.nodes?.length) rule.replaceWith(rule.nodes)
  else rule.remove()
}

/** Questions about the browser whose answer is known here: colours are worked out below. */
function known(): Plugin {
  return {
    postcssPlugin: 'zontv-old-known',
    Once(root) {
      root.walkAtRules('supports', (rule) => {
        if (/^\(color:\s*(color-mix\(|oklch\(from)/.test(rule.params)) unwrap(rule)
        // Tailwind's starting values of its variables, on every element, for browsers without
        // @property: these have it (85), and it would make every change of a page dearer.
        else if (rule.params.includes('-moz-orient')) rule.remove()
        // Gradients mixed in another colour space (111).
        else if (/linear-gradient\(in/.test(rule.params)) rule.remove()
      })
      root.walkAtRules('container', (rule) => {
        // Its name left out; one that asks for a style, not a size, is only for zon/ui's other designs.
        const size = /^(?:[\w-]+\s+)?((?:not\s*)?\(\s*(?:min-|max-)?(?:width|inline-size)\b.*\))$/.exec(rule.params.trim())?.[1]
        if (!size) return void rule.remove()
        rule.name = 'media'
        rule.params = size.replace(/^not\s*/, 'not all and ')
      })
      // What an element looks like before it first shows (117): there at once instead.
      root.walkAtRules('starting-style', (rule) => void rule.remove())
    },
  }
}

/** Where a value's function (its name at `at`) ends: past its closing bracket. */
function endOf(value: string, at: number): number {
  let depth = 0
  for (let i = value.indexOf('(', at); i < value.length; i++) {
    if (value[i] === '\\') i++
    else if (value[i] === '(') depth++
    else if (value[i] === ')' && !--depth) return i + 1
  }
  return value.length
}

/** Every outermost call of the functions `names` matches, replaced; undefined keeps it out. */
function replaceCalls(value: string, names: RegExp, by: (call: string) => string | undefined): string | undefined {
  let out = ''
  let rest = value
  for (let found = names.exec(rest); found; found = names.exec(rest)) {
    const end = endOf(rest, found.index)
    const now = by(rest.slice(found.index, end))
    if (now === undefined) return undefined
    out += rest.slice(0, found.index) + now
    rest = rest.slice(end)
  }
  return out + rest
}

/** Splits at commas or spaces that are in no bracket (nor part of a class's name, after a backslash). */
export function parts(value: string, by: ',' | ' '): string[] {
  const out: string[] = []
  let depth = 0
  let now = ''
  for (const c of value.trim().match(/\\.|[^]/g) ?? []) {
    if (c === '(') depth++
    if (c === ')') depth--
    if (c === by && !depth) {
      if (now.trim() || by === ',') out.push(now.trim())
      now = ''
    } else now += c
  }
  return [...out, now.trim()]
}

/** Selectors of the page itself, in the theme it always has. */
const THEME = /(^|,)\s*(:root|:host|html|\.dark)\s*(,|$)/
/** The themes zon/ui brings beside it, chosen by a class nothing here has. */
const OTHER_THEMES = /^(\.theme-[\w-]+\s*(,|$)\s*)+$/
const NEW_COLOURS = /\b(color-mix|oklch|oklab|lab|lch|color)\(/

/**
 * The theme's own variables (set on the page, nowhere else) put into the colours made of them, and
 * those worked out. A colour of a variable that changes below the page can't be: such a
 * declaration goes, and the plain one Tailwind writes before it stays.
 */
function colours(): Plugin {
  return {
    postcssPlugin: 'zontv-old-colours',
    Once(root) {
      const theme = new Map<string, { value: string; rank: number }>()
      const changing = new Set<string>()
      const layers = new Map<string, number>()
      root.walkAtRules('layer', (rule) => {
        for (const name of rule.params.split(',')) if (!layers.has(name.trim())) layers.set(name.trim(), layers.size)
      })
      const unlayered = layers.size
      root.walkDecls(/^--/, (decl) => {
        const rule = decl.parent as Rule
        if (rule.type === 'rule' && OTHER_THEMES.test(rule.selector)) return
        let rank = unlayered
        let always = rule.type === 'rule' && THEME.test(rule.selector)
        for (let up: Container | undefined = rule.parent as Container | undefined; up && up.type !== 'root'; up = up.parent as Container | undefined) {
          const at = up as unknown as AtRule
          if (at.name === 'layer') rank = layers.get(at.params) ?? rank
          else always = false
        }
        if (!always) return void changing.add(decl.prop)
        const was = theme.get(decl.prop)
        if (!was || rank >= was.rank) theme.set(decl.prop, { value: decl.value, rank })
      })

      /** A value with no variable left in it, or undefined. */
      const settled = (value: string, depth = 0): string | undefined =>
        depth > 12
          ? undefined
          : replaceCalls(value, /\bvar\(/, (call) => {
              const [name = '', ...fallback] = parts(call.slice(4, -1), ',')
              const own = theme.get(name)
              if (own && !changing.has(name)) return settled(own.value, depth + 1)
              // zon/ui's --design-…: set only by its other designs, which ZonTV doesn't use.
              if (!own && !changing.has(name) && name.startsWith('--design-') && fallback.length) return settled(fallback.join(', '), depth + 1)
              return undefined
            })

      const worked = (call: string): string | undefined => {
        // Text is in the foreground's colour nearly everywhere; "half of the text's own" is half of that.
        const plain = settled(call.replace(/\bcurrentcolor\b/gi, 'var(--foreground)'))
        const value = plain && parseComponentValue(tokenize({ css: plain }))
        const found = value && color(value)
        return found ? serializeRGB(found).toString() : undefined
      }

      root.walkDecls((decl) => {
        // The colour space a gradient is mixed in (111).
        if (/ in ok(lab|lch)\b/.test(decl.value)) decl.value = decl.value.replace(/ in ok(lab|lch)\b/g, '')
        if (!NEW_COLOURS.test(decl.value)) return
        const value = replaceCalls(decl.value, NEW_COLOURS, worked)
        if (value !== undefined) decl.value = value
        else {
          const rule = decl.parent as Rule
          decl.remove()
          if (!rule.nodes?.length) rule.remove()
        }
      })
    },
  }
}

/** Always so: the dark theme. */
const DARK = /:where\(\.dark,\s*\.dark \*[^)]*\)/g
/** Never so: zon/ui's other designs, and languages written from the right (ZonTV has none). */
const NEVER = /\[data-design\]|\[dir=["']?rtl["']?\]|:lang\(/
/** "The second of these" (111), of buttons joined into one, which only the web's pages have. */
const NTH_OF = /:nth-(last-)?child\(\s*\d+ of/

function selectors(): Plugin {
  return {
    postcssPlugin: 'zontv-old-selectors',
    Once(root) {
      root.walkRules((rule) => {
        if ((rule.parent as AtRule | undefined)?.name?.endsWith('keyframes')) return
        const kept = askable(rule.selector.replace(DARK, ''))
        if (kept) rule.selector = kept
        else rule.remove()
      })
    },
  }
}

/** A `:has()`'s place in the list shims.ts watches; -1: not in it. */
const watchedAt = (inside: string) => WATCHED.findIndex(({ has }) => has === inside.replace(/["']/g, '').replace(/\s*([>,])\s*/g, '$1'))

/**
 * A list of selectors without what can't be true here (NEVER) or can't be asked: of `:has()`, only
 * where a TV shows it, as the attribute shims.ts puts on the element while it holds that; the
 * others only fine-tune what a TV doesn't show. Undefined where nothing is left. `:where()` turns
 * into `:is()`: its weight of zero can't be said in old CSS, and layers decide nearly everywhere.
 */
function askable(list: string): string | undefined {
  const kept = parts(list, ',').map(askableOne).filter((one) => one !== undefined)
  return kept.length ? kept.join(',') : undefined
}

function askableOne(selector: string): string | undefined {
  if (NTH_OF.test(selector)) return undefined
  let out = ''
  let outside = ''
  let rest = selector
  for (let found = /:(is|where|not|has)\(/.exec(rest); found; found = /:(is|where|not|has)\(/.exec(rest)) {
    const end = endOf(rest, found.index)
    const inside = rest.slice(found.index + found[0].length, end - 1)
    out += rest.slice(0, found.index)
    outside += rest.slice(0, found.index)
    rest = rest.slice(end)
    if (found[1] === 'has') {
      const at = watchedAt(inside)
      if (at < 0) return undefined
      out += `[data-has~="${at}"]`
      continue
    }
    const now = askable(inside)
    if (now) out += `${found[1] === 'not' ? ':not' : ':is'}(${now})`
    // Not something that is never so: always so.
    else if (found[1] !== 'not') return undefined
  }
  if (NEVER.test(outside + rest)) return undefined
  return out + rest || undefined
}

const SIDES: Record<string, string> = { 'inline-start': 'left', 'inline-end': 'right', 'block-start': 'top', 'block-end': 'bottom' }
const CORNERS: Record<string, string> = { 'start-start': 'top-left', 'start-end': 'top-right', 'end-start': 'bottom-left', 'end-end': 'bottom-right' }

/**
 * A side by the writing's direction as the side it is, left to right as all of ZonTV's languages
 * are. Some of these came with 87 and 89; the others with them, as Lightning CSS puts two back into one.
 */
function sides(decl: Declaration) {
  const corner = /^border-(start|end)-(start|end)-radius$/.exec(decl.prop)
  if (corner) decl.prop = `border-${CORNERS[`${corner[1]}-${corner[2]}`]}-radius`
  const [, of = '', axis = '', end, more = ''] = /^(margin|padding|border|inset|scroll-margin|scroll-padding)-(inline|block)(-start|-end)?(-\w+)?$/.exec(decl.prop) ?? []
  if (!of) return
  const named = (which: string) => (of === 'inset' ? '' : `${of}-`) + SIDES[axis + which]! + more
  if (end) return void (decl.prop = named(end))
  // Both at once: two values, unless it is a border's whole line, or one that can't be told apart.
  const values = of === 'border' ? [decl.value] : parts(decl.value, ' ')
  decl.cloneBefore({ prop: named('-start'), value: values[0]! })
  decl.prop = named('-end')
  decl.value = values[1] ?? values[0]!
}

/**
 * The screen's height without a phone's bars (108), and widths of a container (105): the screen's
 * own.
 */
function units(): Plugin {
  return {
    postcssPlugin: 'zontv-old-units',
    Once(root, { postcss }) {
      // Read back by shims.ts, which sets the height where the browser can't (88).
      // What can't be used just now (102): a remote passes over it by itself (tv/spatial.ts), a pointer here.
      root.append({ selector: '[inert], [inert] *', nodes: [postcss.decl({ prop: 'pointer-events', value: 'none', important: true })] })
      root.walkDecls('aspect-ratio', (decl) => void decl.after({ prop: '--old-ratio', value: decl.value === 'var(--aspect-video)' ? '16/9' : decl.value }))
    },
    Declaration(decl) {
      sides(decl)
      // Cut without being scrollable (90): hidden looks the same.
      if (decl.prop === 'overflow' && decl.value === 'clip') decl.value = 'hidden'
      if (/\d(d|s|l)v[hw]\b|\dcq[wi]\b/.test(decl.value)) decl.value = decl.value.replace(/(\d)[dsl](v[hw])\b/g, '$1$2').replace(/(\d)cq[wi]\b/g, '$1vw')
    },
  }
}

/** Each with a value that changes nothing where a rule sets none: "nothing at all" is what 118 stumbles over. */
const RESTING = { translate: 'translate(0)', rotate: 'rotate(0)', scale: 'scale(1)', transform: 'translate(0)' }
const TRANSFORM = Object.keys(RESTING).map((part) => `var(--old-${part})`).join(' ')
const OWN = /^(translate|rotate|scale)$/

/** One of the three as the function of the same name. */
function asFunction(prop: string, value: string): string {
  if (/^(none|initial|unset|revert)$/.test(value.trim())) return 'initial'
  if (prop === 'rotate') return `rotate(${value})`
  const values = parts(value, ' ').map((v) => (prop === 'scale' ? v.replace(/^(-?[\d.]+)%$/, (_, n: string) => String(Number(n) / 100)) : v))
  return `${prop}${values.length === 3 ? '3d' : ''}(${values.join(', ')})`
}

function transforms(): Plugin {
  const once = (list: string) => [...new Set(parts(list, ',').map((p) => p.replace(/^(translate|scale|rotate)\b/, 'transform')))].join(', ')
  return {
    postcssPlugin: 'zontv-old-transforms',
    Once(root: Root, { postcss }) {
      root.walkRules((rule) => {
        const own = rule.nodes.filter((n: ChildNode): n is Declaration => n.type === 'decl' && (OWN.test(n.prop) || n.prop === 'transform'))
        const inKeyframes = (rule.parent as AtRule | undefined)?.name?.endsWith('keyframes')
        if (inKeyframes) {
          if (!own.some((d) => OWN.test(d.prop))) return
          const value = own.map((d) => (d.prop === 'transform' ? d.value : asFunction(d.prop, d.value))).filter((v) => v !== 'initial').join(' ')
          own[0]!.before(postcss.decl({ prop: 'transform', value: value || 'none' }))
          own.forEach((d) => d.remove())
          return
        }
        for (const decl of own) {
          const important = decl.important
          const value = decl.prop === 'transform' ? (decl.value === 'none' ? 'initial' : decl.value) : asFunction(decl.prop, decl.value)
          decl.replaceWith(postcss.decl({ prop: `--old-${decl.prop}`, value, important }), postcss.decl({ prop: 'transform', value: TRANSFORM, important }))
        }
      })
      root.walkDecls(/^(--tw-scale-[xyz])$/, (decl) => {
        decl.value = decl.value.replace(/^(-?[\d.]+)%$/, (_, n: string) => String(Number(n) / 100))
      })
      root.walkDecls(/^(transition|transition-property|will-change)$/, (decl) => {
        if (/\b(translate|scale|rotate)\b/.test(decl.value)) decl.value = once(decl.value)
      })
      for (const [part, resting] of Object.entries(RESTING))
        root.append(postcss.atRule({ name: 'property', params: `--old-${part}`, nodes: [postcss.decl({ prop: 'syntax', value: '"*"' }), postcss.decl({ prop: 'inherits', value: 'false' }), postcss.decl({ prop: 'initial-value', value: resting })] }))
    },
  }
}
