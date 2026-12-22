import { icons } from 'licht-icons'
import { compose, site } from '../site.config.ts'
import { alsoSeen, films, licences } from './films.ts'

/** What the pages share, filled in while the site is built. Written as `<!--@name words-->` in them. */

const esc = (text: string) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;')
/** Lines of code, each a block of its own: a long one goes on below, set in by its own depth and two more. */
const block = (lines: string[]) =>
  lines.map((line, i) => `<span class="line" style="--in: ${/^(?:<[^>]+>)? */.exec(line)![0].replace(/<[^>]+>/, '').length + 2}">${line}${i < lines.length - 1 ? '\n' : ''}</span>`).join('')
/** Broken between words only, never after a hyphen: "--volumes" is one. */
const words = (line: string) => line.replace(/[^ ]+/g, (word) => `<span class="word">${esc(word)}</span>`)
const icon = (name: string) => (icons as Record<string, string>)[name]!.replace('<svg ', '<svg aria-hidden="true" ')
/** The mark, as the app draws it (apps/web/src/components/TvLogo.tsx BANDS). */
const mark = `<svg class="mark" viewBox="3 3 26 26" fill="currentColor" aria-hidden="true">${(
  [
    [0.7, 'M26.334 9.9A12 12 0 0 0 16.207 4.002A9.312 9.312 0 0 1 24 9.9L26.334 9.9Z'],
    [0.7, 'M10.185 5.503A12 12 0 0 0 5.666 9.9L6.639 9.9A9.312 9.312 0 0 1 10.185 5.503Z'],
    [-0.9, 'M26.954 11.1A12 12 0 0 1 27.949 14.9L24.488 14.9A9.312 9.312 0 0 0 24.375 11.1L26.954 11.1Z'],
    [-0.9, 'M4.051 14.9A12 12 0 0 1 5.046 11.1L6.264 11.1A9.312 9.312 0 0 0 6.151 14.9L4.051 14.9Z'],
    [0.9, 'M28 16.1A12 12 0 0 1 27.349 19.9L21.86 19.9A9.312 9.312 0 0 0 24.192 16.1L28 16.1Z'],
    [0.9, 'M4.651 19.9A12 12 0 0 1 4 16.1L6.448 16.1A9.312 9.312 0 0 0 8.779 19.9L4.651 19.9Z'],
    [-0.3, 'M26.862 21.1A12 12 0 0 1 5.138 21.1L10.277 21.1A9.312 9.312 0 0 0 20.362 21.1L26.862 21.1Z'],
  ] as const
)
  .map(([dx, d]) => `<path transform="translate(${dx} 0)" d="${d}"/>`)
  .join('')}</svg>`

const places = [
  ['index', 'Home'],
  ['install', 'Install'],
  ['apps', 'Apps'],
  ['faq', 'FAQ'],
] as const

const file = (page: string) => (page === 'index' ? './' : `./${page}.html`)

const parts: Record<string, (words: string, page: string) => string> = {
  /** Title and description of the page: `<!--@head title | description-->`. */
  head(words, page) {
    const [title, description] = words.split('|').map((w) => esc(w.trim())) as [string, string]
    const at = site.siteUrl && `${site.siteUrl}${page === 'index' ? '' : `${page}.html`}`
    return `<meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
    <title>${title}</title>
    <meta name="description" content="${description}" />
    <meta name="theme-color" content="#000000" />
    <meta name="color-scheme" content="dark" />
    <link rel="icon" type="image/svg+xml" href="./art/favicon.svg" />
    <meta property="og:type" content="website" />
    <meta property="og:site_name" content="${site.name}" />
    <meta property="og:title" content="${title}" />
    <meta property="og:description" content="${description}" />
    <meta property="og:image" content="${site.siteUrl || './'}social.jpg" />
    <meta property="og:image:width" content="1200" />
    <meta property="og:image:height" content="630" />
    <meta property="og:image:alt" content="A dark living room with a crescent of light over the sofa, and the words: Your Jellyfin, made for the sofa." />
    <meta name="twitter:card" content="summary_large_image" />${
      at && `\n    <link rel="canonical" href="${at}" />\n    <meta property="og:url" content="${at}" />`
    }
    <link rel="preload" href="./node_modules/licht/files/LichtSerif-Regular.woff2" as="font" type="font/woff2" crossorigin />
    <link rel="preload" href="./node_modules/licht/files/LichtSans-Regular.woff2" as="font" type="font/woff2" crossorigin />
    <link rel="stylesheet" href="./src/style.css" />
    <script type="module" src="./src/main.ts"></script>`
  },

  nav(_, page) {
    const cell = (inner: string, name: string, link: string) => link.replace('$', `class="cell${name === 'Home' ? ' cell-home' : ''}"`).replace('%', inner)
    const items = [
      ...places.map(([to, name]) => {
        const inner = name === 'Home' ? `<span class="home-mark">${mark}</span><span class="home-word">Home</span>` : name
        return { inner, name, link: `<a $ href="${file(to)}"${to === page ? ' aria-current="page"' : ''}${name === 'Home' ? ' aria-label="Home"' : ''}>%</a>` }
      }),
      ...(site.repoUrl ? [{ inner: icon('github'), name: 'Source', link: `<a $ href="${site.repoUrl}" aria-label="Source code">%</a>` }] : []),
    ]
    // The white copy lies over the first, seen only where the focus is (as the TV's TopBar).
    return `<a class="skip" href="#main">Skip to content</a>
    <header${page === 'index' ? ' data-over' : ''}>
    <a class="corner" href="./" aria-label="ZonTV, home" tabindex="-1">${mark}</a>
    <nav class="capsule" aria-label="Main">
      <span class="here" aria-hidden="true"></span>
      ${items.map((i) => cell(i.inner, i.name, i.link)).join('\n      ')}
      <span class="lit" aria-hidden="true">${items.map((i) => `<span class="cell${i.name === 'Home' ? ' cell-home' : ''}">${i.inner}</span>`).join('')}</span>
    </nav>
    </header>`
  },

  cards: () =>
    films
      .map(
        (f, i) => `<li><button type="button" class="card" data-film="${f.id}" aria-label="${esc(f.name)}, ${f.year}" aria-describedby="about-${f.id}">
              <span class="art"><img src="./art/${f.id}-card.avif" alt="" width="640" height="360" decoding="async"${i > 3 ? ' loading="lazy"' : ''} /><span class="name" aria-hidden="true">${esc(f.name)}</span></span>
            </button><p id="about-${f.id}" hidden>${esc(f.story)}</p></li>`,
      )
      .join('\n            '),

  icon: (name) => icon(name),
  mark: () => mark,

  /** A command to copy: `<!--@command docker compose up -d-->`. A long one wraps; what is copied is one line. */
  command: (lines) =>
    `<div class="command" data-copy><pre><code>${block(lines.split('\n').map(words))}</code></pre><button type="button" class="copy" hidden><span class="copy-icon">${icon('copy')}</span><span class="copy-word">Copy</span></button></div>`,

  /** The Compose file, everything but the line to change set back. Before a release it is only shown. */
  compose() {
    const lines = compose.trimEnd().split('\n').map((line) => {
      if (!line.includes(site.jellyfinSetting)) return esc(line)
      const [before] = line.split(site.jellyfinExample) as [string]
      return `<span class="line-change">${esc(before)}<span class="address">${site.jellyfinExample}</span>"</span>`
    })
    const does = site.released
      ? `<span class="compose-does"><a class="download" href="./docker-compose.yml" download>Download</a><button type="button" class="copy" hidden><span class="copy-icon">${icon('copy')}</span><span class="copy-word">Copy</span></button></span>`
      : '<span class="compose-does"><span class="soon">Not released yet</span></span>'
    return `<div class="compose"${site.released ? ' data-copy' : ''} data-example="${site.jellyfinExample}">
            <div class="compose-top"><span class="file">docker-compose.yml</span>${does}</div>
            <pre tabindex="0" role="group" aria-label="The Compose file"><code>${block(lines)}</code></pre>
            <p class="note" data-note role="status" hidden></p>
          </div>`
  },

  /** Every picture that isn't ours, on the credits page. */
  credits: () =>
    [...films.map((f) => ({ ...f, title: f.title ?? f.name })), ...alsoSeen.map((f) => ({ ...f, attribution: undefined }))]
      .map(
        (f) =>
          `<div><dt><a href="${f.page}">${esc(f.title)}</a></dt><dd>${f.attribution ? `<span class="as-asked">${esc(f.attribution)}</span> ` : ''}${esc(f.makers)}, ${f.year}. <a href="${licences[f.licence]}">${f.licence}</a>, <a href="${f.source}" aria-label="Source of the ${esc(f.title)} picture">source</a></dd></div>`,
      )
      .join('\n          '),

  footer(_, page) {
    const links = [...places.slice(1).map(([to, name]) => [file(to), name, to] as const), [file('credits'), 'Picture credits', 'credits'] as const]
    return `<footer class="foot">
      <div class="foot-top">
        <a class="foot-mark" href="./">${mark}<span>${site.name}</span></a>
        <nav class="foot-links" aria-label="More"><ul>
          ${links.map(([to, name, id]) => `<li><a href="${to}"${id === page ? ' aria-current="page"' : ''}>${name}</a></li>`).join('\n          ')}${site.repoUrl ? `\n          <li><a href="${site.repoUrl}">Source code</a></li>` : ''}
        </ul></nav>
      </div>
      <div class="foot-words">
        <p>${site.name} is an independent project. It is not affiliated with or endorsed by Jellyfin.</p>
        <p>Free under the <a href="https://www.mozilla.org/en-US/MPL/2.0/">Mozilla Public License 2.0</a>. This site sets no cookies and counts no visits.</p>
      </div>
    </footer>`
  },
}

/** `<!--@if released-->…<!--@else-->…<!--@end-->`: what a page says with and without a setting. The innermost first. */
function choose(html: string): string {
  const one = /<!--@if (\w+)-->((?:(?!<!--@(?:if|else))[\s\S])*?)(?:<!--@else-->((?:(?!<!--@if)[\s\S])*?))?<!--@end-->/g
  const next = html.replace(one, (_, key: string, yes: string, no = '') => (site[key as keyof typeof site] ? yes : no))
  return next === html ? html : choose(next)
}

export function fill(html: string, page: string): string {
  let out = choose(html)
  // Twice: a part may stand inside another file taken in.
  for (let i = 0; i < 2; i++)
    out = out.replace(/<!--@(\w+)\s*([\s\S]*?)-->/g, (_, name: string, words: string) => {
      const part = parts[name]
      if (!part) throw new Error(`${page}.html asks for a part that isn't there: ${name}`)
      return part(words.trim(), page)
    })
  return out.replace(/\{\{(\w+)\}\}/g, (_, key: string) => {
    if (!(key in site)) throw new Error(`${page}.html asks for a setting that isn't there: ${key}`)
    return esc(String(site[key as keyof typeof site]))
  })
}
