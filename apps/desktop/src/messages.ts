import type { Found, Problem } from './server.ts'

/** What the page's bridge says to the window, and nothing else. It is told one thing, whether the window fills the screen ('page:whole'). */
export type PageSays = 'painted' | 'controlsHidden' | 'controlsShown'
export const PAGE_SAYS: readonly string[] = ['painted', 'controlsHidden', 'controlsShown'] satisfies PageSays[]

/** What the cover over the page shows. */
export type Cover =
  | { at: 'welcome' }
  /** Over the page as it is, or over nothing where there is none to see. */
  | { at: 'settings'; server: string; bare: boolean }
  | { at: 'loading' }
  | { at: 'failed'; problem: Problem; server: string }
  | { at: 'crashed' }
  /** Fading, before it is taken away. */
  | { at: 'gone' }

export type CoverAsks = 'retry' | 'change' | 'close'
export const COVER_ASKS: readonly string[] = ['retry', 'change', 'close'] satisfies CoverAsks[]

/** The cover page's bridge, as it stands on its window. */
export interface CoverBridge {
  language: () => Promise<string>
  onShow: (show: (cover: Cover) => void) => void
  find: (typed: string) => Promise<Found>
  ask: (what: CoverAsks) => void
}
