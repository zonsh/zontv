import defaultFont from 'jassub/dist/default.woff2?url'
import modernWasmUrl from 'jassub/dist/wasm/jassub-worker-modern.wasm?url'
import wasmUrl from 'jassub/dist/wasm/jassub-worker.wasm?url'
import workerUrl from 'jassub/dist/worker/worker.js?worker&url'
import { fontFamiliesOf, fontsFor } from './assFonts'
import { fetchFilm } from './atHome'
import { fetchSubtitles, whenPlayable } from './pictureSubtitles'
import { isTv } from '../tv/detect'

/**
 * Whether this browser can draw ASS itself (in a worker, on a canvas it hands over): Safari 17,
 * Chrome and Firefox of the last years. Elsewhere the server's plain WebVTT version shows instead.
 * Not on a TV: its browser says it can, but libass with a show's fonts (often 10 MB and more) is
 * too much for it, and LG's showed no subtitles at all. The words, plainly, rather than nothing.
 */
export const canDrawAss =
  !isTv &&
  typeof Worker !== 'undefined' &&
  typeof WebAssembly !== 'undefined' &&
  typeof OffscreenCanvas !== 'undefined' &&
  'transferControlToOffscreen' in HTMLCanvasElement.prototype

/** A font a file carries: its name, and where the server hands it out for this episode. */
export interface FontFile {
  name: string
  url: string
}

/**
 * The fonts already fetched, by name. A show's episodes carry the same fonts (often 10 MB and
 * more), but at each episode's own address, so the browser's cache never matches them: kept here,
 * the next episode doesn't fetch them again. Up to a limit, the oldest going first.
 */
const fontCache = new Map<string, Promise<Uint8Array | undefined>>()
const fontSizes = new Map<string, number>()
const FONT_CACHE_BYTES = 120 * 1024 * 1024
/** Generous: a large CJK font, extracted by the server on first ask, over a slow connection. */
const FONT_TIMEOUT_MS = 60_000

function loadFont(font: FontFile): Promise<Uint8Array | undefined> {
  const key = font.name.toLowerCase()
  const known = fontCache.get(key)
  if (known) {
    // Used again: newest now.
    fontCache.delete(key)
    fontCache.set(key, known)
    return known
  }
  // With a deadline: a stalled request would keep the subtitles waiting, and, kept in the cache,
  // every later episode naming the font. Past it the font is left out like one that failed.
  const loading = fetchFilm(font.url, { signal: AbortSignal.timeout(FONT_TIMEOUT_MS) })
    .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status)))))
    .then((buffer) => {
      fontSizes.set(key, buffer.byteLength)
      let total = [...fontSizes.values()].reduce((a, b) => a + b, 0)
      for (const old of fontCache.keys()) {
        if (total <= FONT_CACHE_BYTES || old === key) break
        total -= fontSizes.get(old) ?? 0
        fontCache.delete(old)
        fontSizes.delete(old)
      }
      return new Uint8Array(buffer)
    })
    // One that won't load is left out (libass falls back), and asked for again next time.
    .catch(() => {
      fontCache.delete(key)
      return undefined
    })
  fontCache.set(key, loading)
  return loading
}

/** The file's fonts, from the cache where an earlier episode brought them. */
async function loadFonts(fonts: FontFile[]): Promise<Uint8Array[]> {
  return (await Promise.all(fonts.map(loadFont))).filter((data): data is Uint8Array => !!data)
}

/**
 * ASS subtitles (most anime) as they're meant to look: placed, styled, animated, in the fonts the
 * file carries. libass (through JASSUB) draws them over the video, in step with it; the WebVTT the
 * server would make of them keeps only the words. Loaded once such a track is chosen; until the
 * file is there, a note says so, and one that never comes says that, as for picture subtitles.
 */
export function drawAssSubtitles(url: string, fonts: FontFile[], preparing: string, failed: string) {
  return (video: HTMLVideoElement, layer: HTMLElement) => {
    const stop = new AbortController()
    const note = document.createElement('p')
    note.className =
      'absolute inset-x-0 bottom-4 mx-auto w-fit max-w-[90%] rounded-item bg-background/80 px-2 py-0.5 text-center text-15 text-balance text-muted-foreground transition-opacity duration-(--duration) in-data-idle:opacity-0'
    note.textContent = preparing
    const later = setTimeout(() => layer.append(note), 1500)
    const arrived = () => {
      clearTimeout(later)
      note.remove()
    }

    let renderer: { destroy: () => Promise<void>; renderer: { addFonts: (fonts: Uint8Array[]) => Promise<boolean> } } | undefined
    // The file now (it's small, and the server may first have to cut it out); once the video can
    // play, the fonts this track names (not all the file carries: most are other tracks'), and then
    // the renderer. A family found in none of them leaves the others to come afterwards, while the
    // subtitles already show.
    Promise.all([import('jassub'), fetchSubtitles(url, stop.signal), whenPlayable(video, stop.signal)])
      .then(async ([{ default: JASSUB }, file]) => {
        const subContent = new TextDecoder().decode(file)
        const { used, complete } = fontsFor(fontFamiliesOf(subContent), fonts)
        const fontData = await loadFonts(used)
        arrived()
        if (stop.signal.aborted) return
        // On its own canvas beside the video, where JASSUB fits it to the picture: not in the layer,
        // which rises with the controls (signs belong where they are on the picture).
        const drawing = new JASSUB({
          video,
          subContent,
          fonts: fontData,
          availableFonts: { 'liberation sans': defaultFont },
          workerUrl,
          wasmUrl,
          modernWasmUrl,
        })
        renderer = drawing
        if (complete) return
        const rest = await loadFonts(fonts.filter((f) => !used.includes(f)))
        if (!stop.signal.aborted && rest.length) await drawing.ready.then(() => drawing.renderer.addFonts(rest))
      })
      .catch(() => {
        arrived()
        // As for picture subtitles: said, until another track is chosen (the cleanup takes it away).
        if (stop.signal.aborted) return
        note.textContent = failed
        layer.append(note)
      })

    return () => {
      stop.abort()
      arrived()
      void renderer?.destroy()
    }
  }
}
