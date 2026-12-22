import { type Origin, originText } from './address.ts'

/**
 * What passes between the page and the app. The page says one word at a time through `zontvApp`, as it
 * does to the Android app (apps/web/src/tv/androidApp.ts); the app answers nothing.
 *
 * Vega's web view gives `ReactNativeWebView` to the pages it shows, and Amazon doesn't say whether a
 * frame from elsewhere (a trailer) gets it too. So each word carries a key only the server's own page
 * is given: anything without it is passed over.
 */
export type Word = 'leave' | 'address' | 'playing' | 'idle'

export type Said = { word: Word } | { back: boolean } | { at: string }

const WORDS: readonly string[] = ['leave', 'address', 'playing', 'idle'] satisfies Word[]

export const newKey = () => Array.from({ length: 4 }, () => Math.random().toString(36).slice(2)).join('')

/** Only on the server's own page, and not in a frame. */
const onPage = (origin: Origin, script: string) => `(function(){if(window!==window.top||location.origin!==${JSON.stringify(originText(origin))})return;${script}})();true;`

const post = (key: string, value: string) => `window.ReactNativeWebView&&window.ReactNativeWebView.postMessage(JSON.stringify({key:${JSON.stringify(key)},${value}}))`

/** Before the page's own code runs. */
export const bridgeScript = (origin: Origin, key: string) => onPage(origin, `window.zontvApp={postMessage:function(w){${post(key, 'word:String(w)')}}}`)

/**
 * Back, as the page's TV layout knows it. The page says whether it took it: `dispatchEvent` is false
 * where a listener prevented the default, which the layout does for every Back.
 */
export const backScript = (origin: Origin, key: string) =>
  onPage(
    origin,
    `var at=document.activeElement||document.body;var took=!!at&&!at.dispatchEvent(new KeyboardEvent('keydown',{key:'GoBack',code:'BrowserBack',bubbles:true,cancelable:true}));${post(key, 'back:took')}`,
  )

/** Another app is in front: nothing plays on, and the page says where it is, to come back to if the system ends the app. */
export const hiddenScript = (origin: Origin, key: string) =>
  onPage(origin, `document.querySelectorAll('video,audio').forEach(function(v){v.pause()});${post(key, 'at:location.href')}`)

/** What the page said, or nothing where it wasn't the page. */
export function hear(data: string, key: string): Said | undefined {
  let said: { key?: unknown; word?: unknown; back?: unknown; at?: unknown }
  try {
    said = JSON.parse(data) as typeof said
  } catch {
    return undefined
  }
  if (typeof said !== 'object' || said === null || said.key !== key) return undefined
  if (typeof said.word === 'string' && WORDS.includes(said.word)) return { word: said.word as Word }
  if (typeof said.back === 'boolean') return { back: said.back }
  if (typeof said.at === 'string') return { at: said.at }
  return undefined
}

/**
 * Whether the web view may load an address. It asks for frames as well as pages without saying which,
 * so the one place ZonTV frames, YouTube's player for trailers (components/Trailer.tsx), is allowed by
 * its address; should a page ever open that itself, the app goes back to ZonTV (App.tsx).
 */
export const mayLoad = (own: boolean, url: string) => own || url === 'about:blank' || url.startsWith('https://www.youtube-nocookie.com/embed/')
