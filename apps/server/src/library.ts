import { existsSync } from 'node:fs'
import type { DatabaseSync } from 'node:sqlite'
import { localPath, setting } from './settings.ts'

/**
 * Optional: an index of what is really on disk, kept by whatever manages the library's files (the
 * only writer) in a SQLite file, named by ZONTV_LIBRARY_INDEX and read here read-only. What it has
 * to hold is in docs/configuration.md; ZonTV follows its changes by number.
 *
 * It tells real titles from Jellyfin's leftovers: items still listed whose files are gone.
 */

const FILE = setting('ZONTV_LIBRARY_INDEX')
const FOLLOW_MS = 60_000
/** How long after Jellyfin adds something the index has to have seen it before it counts as gone. */
const GRACE_MS = 60 * 60_000

let db: DatabaseSync | undefined
let seq = 0
let roots: string[] = []
const files = new Set<string>()
/** When the index last looked at the disk (its last change or build). */
let seen = 0

function readAll() {
  files.clear()
  for (const r of db!.prepare('SELECT path FROM files').all() as { path: string }[]) files.add(r.path)
  roots = (db!.prepare('SELECT DISTINCT root FROM files WHERE root IS NOT NULL').all() as { root: string }[]).map((r) => `${r.root.replace(/\/$/, '')}/`)
}

function follow() {
  const meta = Object.fromEntries((db!.prepare('SELECT key, value FROM meta').all() as { key: string; value: string }[]).map((r) => [r.key, r.value]))
  const minSeq = Number(meta.min_seq ?? 0)
  if (seq === 0 || seq < minSeq) readAll()
  else {
    const changed = db!.prepare("SELECT key, op FROM changes WHERE seq > ? AND kind = 'file' ORDER BY seq").all(seq) as { key: string; op: string }[]
    for (const c of changed) {
      if (c.op === 'delete') files.delete(c.key)
      else files.add(c.key)
    }
    if (changed.length) roots = (db!.prepare('SELECT DISTINCT root FROM files WHERE root IS NOT NULL').all() as { root: string }[]).map((r) => `${r.root.replace(/\/$/, '')}/`)
  }
  const last = db!.prepare('SELECT max(seq) AS seq, max(at) AS at FROM changes').get() as { seq: number | null; at: number | null }
  seq = last.seq ?? seq
  seen = Math.max(Date.parse(meta.refreshed_at ?? meta.built_at ?? '') || 0, (last.at ?? 0) * 1000)
}

/** Follows the index, where there is one (nothing changes without it). */
export async function keepLibrary(): Promise<void> {
  if (!FILE) return
  if (!existsSync(FILE)) return console.log('library: no file at ZONTV_LIBRARY_INDEX, every title counts')
  const { DatabaseSync } = await import('node:sqlite')
  db = new DatabaseSync(FILE, { readOnly: true })
  const tick = () => {
    try {
      follow()
    } catch (err) {
      console.error('library:', (err as Error).message)
    }
  }
  tick()
  console.log(`library: ${files.size} files in the index`)
  setInterval(tick, FOLLOW_MS).unref()
}

/**
 * Whether a file Jellyfin lists is really there, as far as the index says: in it, or too new for
 * it to have seen yet. Without an index, everything is.
 */
export function onDisk(path: string | null | undefined, added: string | null | undefined): boolean {
  if (!db || !files.size) return true
  const p = localPath(path)
  if (!p || files.has(p)) return true
  // Outside every folder the index covers: a place that isn't the library (a leftover link folder).
  if (!roots.some((r) => p.startsWith(r))) return false
  // In the library but not in the index: gone, unless the index hasn't looked since it came.
  return (Date.parse(added ?? '') || Date.now()) > seen - GRACE_MS
}

export const libraryReady = () => !!db && files.size > 0
