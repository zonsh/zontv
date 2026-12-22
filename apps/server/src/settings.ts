import { readFileSync } from 'node:fs'
// The file itself, not @zontv/core: node runs the jobs as they are, and needs every import's full name.
import { normalizeServerUrl } from '../../../packages/core/src/server.ts'

/*
 * How settings are read, by the server and the nightly jobs (apps/discover, apps/previews) alike.
 * Everything comes from the environment. An empty value counts as none, as docker compose passes
 * one on for every setting left blank.
 */

/** The first of these settings that is set. */
export function setting(...names: string[]): string | undefined {
  for (const name of names) {
    const value = process.env[name]?.trim()
    if (value) return value
  }
  return undefined
}

/**
 * A TOML file of keys another tool already keeps ([jellyfin] url, api_key; [metadata]
 * tmdb_api_key), for those who have one: only read when named.
 */
const keysToml = setting('ZONTV_KEYS_TOML')

/** One named key of one [section], read as a plain string: nothing else of the file is kept. */
function fromToml(section: string, name: string): string | undefined {
  if (!keysToml) return undefined
  try {
    let inSection = false
    for (const line of readFileSync(keysToml, 'utf8').split('\n')) {
      const head = line.match(/^\s*\[([^\]]+)\]\s*$/)
      if (head) {
        inSection = head[1]!.trim() === section
        continue
      }
      const kv = inSection && line.match(/^\s*([A-Za-z0-9_]+)\s*=\s*"([^"]*)"/)
      if (kv && kv[1] === name) return kv[2] || undefined
    }
  } catch {
    // Not there (yet): as without the setting.
  }
  return undefined
}

/** A key from its setting, or from the file `<name>_FILE` names (a docker secret). */
function secret(name: string): string | undefined {
  const value = setting(name)
  if (value) return value
  const file = setting(`${name}_FILE`)
  if (!file) return undefined
  try {
    return readFileSync(file, 'utf8').trim() || undefined
  } catch (err) {
    console.error(`settings: ${name}_FILE can't be read:`, (err as NodeJS.ErrnoException).code ?? 'unknown')
    return undefined
  }
}

/** The Jellyfin API key for what no viewer asks (the catalogue, new episodes, the nightly jobs). */
export const jellyfinKey = (): string | undefined => secret('JELLYFIN_API_KEY') ?? fromToml('jellyfin', 'api_key')

/** The household's own TMDB key, for the nightly discovery. */
export const tmdbKey = (): string | undefined => secret('TMDB_API_KEY') ?? fromToml('metadata', 'tmdb_api_key')

/** Jellyfin's address as it was set, or undefined. JELLYFIN_PROXY_TARGET is its older name. */
export const jellyfinSetting = (): string | undefined => {
  const set = setting('JELLYFIN_URL', 'JELLYFIN_PROXY_TARGET')
  return set && normalizeServerUrl(set)
}

/** Jellyfin's address for the nightly jobs. */
export const jellyfinUrl = (): string => jellyfinSetting() ?? fromToml('jellyfin', 'url') ?? 'http://localhost:8096'

/** The household's language (`de-DE`), for what isn't any one viewer's: names from TMDB, trailers, a clip's sound. */
export const language = (): string => setting('ZONTV_LANGUAGE', 'TMDB_LANGUAGE') ?? 'en-US'

/** ZONTV_PATH_MAP: `<Jellyfin's folder>=<the same folder here>`, several with `;` between. */
export function readPathMap(text: string | undefined): [from: string, to: string][] {
  return (text ?? '')
    .split(';')
    .map((pair) => pair.split('=').map((side) => side.trim().replaceAll('\\', '/').replace(/\/+$/, '')))
    .filter((pair): pair is [string, string] => pair.length === 2 && !!pair[0])
    .sort((a, b) => b[0].length - a[0].length)
}

/**
 * A file's path as Jellyfin gives it, as this machine reads it: by the path map where a folder of
 * it fits; a Windows path otherwise as WSL mounts its drives (`D:\films` → /mnt/d/films).
 */
export function localPath(path: string | null | undefined, map = readPathMap(setting('ZONTV_PATH_MAP'))): string {
  const p = (path ?? '').replaceAll('\\', '/')
  const windows = /^[A-Za-z]:\//.test(p)
  const same = (a: string, b: string) => (windows ? a.toLowerCase() === b.toLowerCase() : a === b)
  for (const [from, to] of map) if (same(p.slice(0, from.length), from) && (p.length === from.length || p[from.length] === '/')) return to + p.slice(from.length)
  return windows && process.platform !== 'win32' ? `/mnt/${p[0]!.toLowerCase()}${p.slice(2)}` : p
}
