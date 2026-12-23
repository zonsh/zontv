import type Hls from 'hls.js/light'
import type { HlsConfig, Loader, LoaderCallbacks, LoaderConfiguration, LoaderContext } from 'hls.js/light'
import { heartbeat, routed, stillHome, useAtHome } from './atHome'

/*
 * A film playing over the home network, and what happens when that ends in the middle of it: the
 * phone leaves the house, the server's address there stops answering (atHome.ts).
 */

/** Without a byte for this long, it is asked whether the way at home still holds. The server may just be converting. */
const QUIET_MS = 1_500
/** How often it is asked while a film plays from there and nothing seems wrong. */
const BEAT_MS = 5_000

/**
 * The film in the video element, by the way it takes now. Where that is the one at home and it ends,
 * what is buffered plays on while `goesOn` finds out whether the connection out here carries this
 * file: if so, it goes on from the public address (`over` hears just before, with where it was); if
 * not, whoever said so puts something else in its place.
 */
export function playFile(
  el: HTMLVideoElement,
  src: string,
  startTime: number,
  { goesOn, over }: { goesOn: () => Promise<boolean>; over: (was: { at: number; play: boolean }) => void },
): (() => void) | undefined {
  const put = (address: string, at: number) => {
    el.src = at > 0 ? `${address}#t=${at}` : address
  }
  const way = routed(src)
  put(way, startTime)
  if (way === src) return undefined

  let started = false
  let done = false
  let leaving = false
  const stop = () => {
    done = true
    clearInterval(beat)
    forget()
    for (const type of ['waiting', 'stalled']) el.removeEventListener(type, ask)
    el.removeEventListener('playing', playing)
    window.removeEventListener('error', failed, true)
  }
  const leave = async () => {
    if (done || leaving) return
    leaving = true
    clearInterval(beat)
    const same = await goesOn().catch(() => true)
    if (done) return
    // Something else takes its place in a moment; until then an error (its buffer is empty) stays unsaid.
    if (!same) return
    stop()
    const at = started ? el.currentTime : startTime
    over({ at, play: !el.paused || !started })
    put(src, at)
  }
  const playing = () => {
    started = true
  }
  // Where home is gone, the state's change below ends it.
  const ask = () => void stillHome()
  const beat = setInterval(() => void heartbeat(), BEAT_MS)
  // Before the player hears it and says so: from the window, on the way down to the element.
  const failed = (event: Event) => {
    if (event.target !== el || done) return
    event.stopImmediatePropagation()
    if (leaving) return
    void stillHome().then((ok) => {
      // Gone: `leave` is on its way.
      if (done || !ok) return
      // The server is there, so it is the film: the player's to say.
      stop()
      el.dispatchEvent(new Event('error'))
    })
  }
  const forget = useAtHome.subscribe((now) => now.place !== 'home' && void leave())
  for (const type of ['waiting', 'stalled']) el.addEventListener(type, ask)
  el.addEventListener('playing', playing)
  window.addEventListener('error', failed, true)
  return stop
}

type LoaderClass = new (config: HlsConfig) => Loader<LoaderContext>

/**
 * hls.js's own loader, each piece by the way it takes at that moment. One that fails at home is
 * fetched from the public address at once, so the film, which has some way to go in its buffer,
 * never notices; and back home the next piece comes from there again.
 */
export function homeLoader(hls: typeof Hls): LoaderClass {
  const Own = hls.DefaultConfig.loader as LoaderClass
  return class {
    private inner: Loader<LoaderContext>
    private timer = 0
    private readonly config: HlsConfig
    context: LoaderContext | null = null

    constructor(config: HlsConfig) {
      this.config = config
      this.inner = new Own(config)
    }

    get stats() {
      return this.inner.stats
    }

    load(context: LoaderContext, config: LoaderConfiguration, callbacks: LoaderCallbacks<LoaderContext>) {
      this.context = context
      const { url } = context
      const way = routed(url)
      if (way === url) return this.inner.load(context, config, callbacks)

      const first = this.inner
      const { stats } = first
      let over = false
      const usual = () => {
        if (over) return
        over = true
        clearInterval(this.timer)
        first.abort()
        first.destroy()
        this.inner = new Own(this.config)
        // hls.js keeps the numbers it was handed at the start: these are them, begun anew.
        const { stats: anew } = this.inner
        Object.assign(stats, anew)
        this.inner.stats = stats
        context.url = url
        this.inner.load(context, config, callbacks)
      }
      let loaded = 0
      this.timer = window.setInterval(() => {
        if (stats.loaded === loaded) void stillHome().then((ok) => !ok && usual())
        loaded = stats.loaded
      }, QUIET_MS)
      const settled =
        <Rest extends unknown[]>(then: (...rest: Rest) => void) =>
        (...rest: Rest) => {
          if (over) return
          clearInterval(this.timer)
          context.url = url
          then(...rest)
        }
      // The playlist's own address stays the public one: what it names is turned into the way at home piece by piece.
      context.url = way
      first.load(context, config, {
        ...callbacks,
        onSuccess: settled((response, ...rest) => callbacks.onSuccess({ ...response, url }, ...rest)),
        onError: (error, ...rest) => {
          // No answer at all, rather than one that says no.
          if (error.code || over) return settled(callbacks.onError)(error, ...rest)
          void stillHome()
          usual()
        },
        // Gone, it would have been noticed before: the server is slow, which hls.js deals with.
        onTimeout: settled(callbacks.onTimeout),
        // Given up here for the other way, that's nobody's business but ours.
        ...(callbacks.onAbort && { onAbort: settled(callbacks.onAbort) }),
      })
    }

    abort() {
      clearInterval(this.timer)
      this.inner.abort()
    }

    destroy() {
      clearInterval(this.timer)
      this.inner.destroy()
      this.context = null
    }

    getCacheAge() {
      return this.inner.getCacheAge?.() ?? null
    }

    getResponseHeader(name: string) {
      return this.inner.getResponseHeader?.(name) ?? null
    }
  }
}
