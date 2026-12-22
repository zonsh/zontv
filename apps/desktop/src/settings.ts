import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { originOf, type Origin } from './server.ts'

export interface Bounds {
  x: number
  y: number
  width: number
  height: number
}

export interface Settings {
  server?: Origin
  zoom: number
  window?: Bounds & { maximized: boolean }
}

/** A browser's steps, the last one chosen kept for the next start. */
export const ZOOM = [0.5, 0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2]
export const nextZoom = (now: number, up: boolean) => (up ? ZOOM.find((z) => z > now) : ZOOM.findLast((z) => z < now)) ?? now

/** Large enough for the web app's desktop layout at every size the window can have. */
export const SMALLEST = { width: 900, height: 580 }
export const FIRST = { width: 1280, height: 800 }

/** What the file says, as far as it makes sense: a damaged one is a first start, never a crash. */
export function read(file: string): Settings {
  let kept: Record<string, unknown> = {}
  try {
    const parsed: unknown = JSON.parse(readFileSync(file, 'utf8'))
    if (parsed && typeof parsed === 'object') kept = parsed as typeof kept
  } catch {
    // None yet, or damaged.
  }
  const w = kept.window as Settings['window']
  return {
    server: typeof kept.server === 'string' ? originOf(kept.server) : undefined,
    zoom: ZOOM.includes(kept.zoom as number) ? (kept.zoom as number) : 1,
    window: w && [w.x, w.y, w.width, w.height].every(Number.isFinite) ? { x: w.x, y: w.y, width: w.width, height: w.height, maximized: w.maximized === true } : undefined,
  }
}

/** Beside, then over the old one, so a power cut leaves one or the other. */
export function write(file: string, settings: object) {
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(`${file}.new`, JSON.stringify(settings, null, 2))
  renameSync(`${file}.new`, file)
}

/**
 * Where the window opens: where it was, if a good part of its top edge is still on a screen (one may
 * be unplugged), else in the middle of the first at the size it had, as far as that fits.
 */
export function place(kept: Bounds | undefined, screens: Bounds[]): Partial<Bounds> & { width: number; height: number } {
  const main = screens[0]!
  const fit = (size: { width: number; height: number }, on: Bounds) => ({
    width: Math.max(SMALLEST.width, Math.min(size.width, on.width)),
    height: Math.max(SMALLEST.height, Math.min(size.height, on.height)),
  })
  if (!kept) return fit(FIRST, main)
  const on = screens.find((s) => {
    const across = Math.min(kept.x + kept.width, s.x + s.width) - Math.max(kept.x, s.x)
    return across >= 200 && kept.y >= s.y - 8 && kept.y <= s.y + s.height - 100
  })
  return on ? { x: kept.x, y: kept.y, ...fit(kept, on) } : fit(kept, main)
}
