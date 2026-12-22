import type { Cover, CoverBridge } from '../messages.ts'
import { words, type Words } from '../words.ts'

/** The app's own screens: where the server is, the wait for its page, and why it can't be had. */
const { app } = window as unknown as { app: CoverBridge }
const main = document.querySelector('main')!

/** ZonTV's mark: the crescent cut into bands (apps/web/src/components/TvLogo.tsx). */
const BANDS: [number, string][] = [
  [0.7, 'M26.334 9.9A12 12 0 0 0 16.207 4.002A9.312 9.312 0 0 1 24 9.9L26.334 9.9Z'],
  [0.7, 'M10.185 5.503A12 12 0 0 0 5.666 9.9L6.639 9.9A9.312 9.312 0 0 1 10.185 5.503Z'],
  [-0.9, 'M26.954 11.1A12 12 0 0 1 27.949 14.9L24.488 14.9A9.312 9.312 0 0 0 24.375 11.1L26.954 11.1Z'],
  [-0.9, 'M4.051 14.9A12 12 0 0 1 5.046 11.1L6.264 11.1A9.312 9.312 0 0 0 6.151 14.9L4.051 14.9Z'],
  [0.9, 'M28 16.1A12 12 0 0 1 27.349 19.9L21.86 19.9A9.312 9.312 0 0 0 24.192 16.1L28 16.1Z'],
  [0.9, 'M4.651 19.9A12 12 0 0 1 4 16.1L6.448 16.1A9.312 9.312 0 0 0 8.779 19.9L4.651 19.9Z'],
  [-0.3, 'M26.862 21.1A12 12 0 0 1 5.138 21.1L10.277 21.1A9.312 9.312 0 0 0 20.362 21.1L26.862 21.1Z'],
]

type Child = Node | string | false | undefined
function el<K extends keyof HTMLElementTagNameMap>(tag: K, set: Partial<Omit<HTMLElementTagNameMap[K], 'style'>>, ...children: Child[]): HTMLElementTagNameMap[K] {
  const made = Object.assign(document.createElement(tag), set)
  made.append(...children.filter((c) => c !== false && c !== undefined))
  return made
}

function drawing(viewBox: string, size: number, paths: [number, string][]) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  for (const [name, value] of Object.entries({ viewBox, width: size, height: size, 'aria-hidden': 'true' })) svg.setAttribute(name, String(value))
  for (const [dx, d] of paths) {
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path')
    path.setAttribute('d', d)
    if (dx) path.setAttribute('transform', `translate(${dx} 0)`)
    svg.append(path)
  }
  return svg
}
const mark = (size: number) => {
  const svg = drawing('3 3 26 26', size, BANDS)
  svg.classList.add('mark')
  return svg
}
const spinner = () => el('span', { className: 'spinner' })

/** The question for the address: asked, looked for, and only taken once ZonTV answers there. */
function serverForm(t: Words, server: string, done: () => void) {
  const field = el('input', { id: 'address', type: 'text', value: server, placeholder: 'tv.example.com', autocomplete: 'off', spellcheck: false })
  const go = el('button', { className: 'primary', type: 'submit' }, t.connect)
  const said = el('div', { className: 'said' })
  said.setAttribute('role', 'status')
  const say = (problem?: [string, string]) => {
    field.setAttribute('aria-invalid', String(!!problem))
    said.replaceChildren(problem ? el('strong', {}, problem[0]) : '', el('p', { className: 'small' }, problem?.[1] ?? t.addressHint))
  }
  const ready = () => (go.disabled = !field.value.trim())
  field.addEventListener('input', () => (say(), ready()))
  say()
  ready()

  let looking = false
  const form = el('form', {}, el('label', { htmlFor: 'address' }, t.address), el('div', { className: 'row' }, field, go), said)
  form.addEventListener('submit', async (event) => {
    event.preventDefault()
    if (looking || !field.value.trim()) return
    looking = true
    say()
    const width = go.offsetWidth
    go.style.width = `${width}px`
    go.setAttribute('aria-busy', 'true')
    go.setAttribute('aria-label', t.looking)
    go.replaceChildren(spinner())
    const found = await app.find(field.value)
    looking = false
    go.removeAttribute('aria-busy')
    go.removeAttribute('aria-label')
    go.replaceChildren(t.connect)
    if ('server' in found) return done()
    say(t.problem(found.problem))
    field.focus()
  })
  return form
}

function screen(t: Words, cover: Cover): Node[] {
  switch (cover.at) {
    case 'welcome':
      return [el('div', { className: 'moon' }, mark(100)), el('section', { className: 'welcome' }, mark(44), el('h1', {}, t.welcome), el('p', {}, t.welcomeLead), serverForm(t, '', () => undefined))]
    case 'settings': {
      const close = el('button', { className: 'close', onclick: () => app.ask('close') })
      close.setAttribute('aria-label', t.close)
      const cross = drawing('0 0 16 16', 16, [[0, 'M3.5 3.5L12.5 12.5M12.5 3.5L3.5 12.5']])
      cross.setAttribute('stroke', 'currentColor')
      cross.setAttribute('stroke-width', '1.4')
      cross.setAttribute('stroke-linecap', 'round')
      close.append(cross)
      const card = el('section', { className: 'settings' }, el('h2', {}, t.server), serverForm(t, cover.server, () => app.ask('close')), el('hr', {}), el('p', { className: 'small' }, t.elsewhere), close)
      card.setAttribute('role', 'dialog')
      card.setAttribute('aria-modal', 'true')
      card.setAttribute('aria-label', t.server)
      return [card]
    }
    case 'failed':
    case 'crashed': {
      const [title, hint] = cover.at === 'crashed' ? t.crashed : t.problem(cover.problem)
      return [
        el(
          'section',
          { className: 'notice' },
          mark(40),
          el('h2', {}, title!),
          el('p', {}, hint!),
          el('div', { className: 'row' }, el('button', { className: 'primary', onclick: () => app.ask('retry') }, t.retry), el('button', { onclick: () => app.ask('change') }, t.change)),
          cover.at === 'failed' && el('p', { className: 'small' }, t.again(cover.server)),
        ),
      ]
    }
    default: {
      const wait = el('section', { className: 'loading' }, mark(40), spinner())
      wait.setAttribute('role', 'status')
      wait.setAttribute('aria-label', t.loading)
      return [wait]
    }
  }
}

const language = await app.language()
document.documentElement.lang = language.slice(0, 2)
const t = words(language)
let now: Cover['at'] | undefined

app.onShow((cover) => {
  now = cover.at
  main.dataset.at = cover.at
  main.toggleAttribute('data-bare', cover.at === 'settings' && cover.bare)
  // What it showed goes with it as it fades.
  if (cover.at === 'gone') return
  main.replaceChildren(...screen(t, cover))
  const first = main.querySelector<HTMLElement>('input, button')
  first?.focus()
  if (first instanceof HTMLInputElement) first.select()
})
addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && now === 'settings') app.ask('close')
})
main.addEventListener('mousedown', (event) => {
  if (event.target === main && now === 'settings') app.ask('close')
})
