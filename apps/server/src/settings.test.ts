import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { untilTime } from './jobs.ts'

/** The settings as read with this environment: the keys file is looked up when the module loads. */
async function withEnv(env: Record<string, string>) {
  vi.resetModules()
  for (const name of ['JELLYFIN_URL', 'JELLYFIN_PROXY_TARGET', 'JELLYFIN_API_KEY', 'JELLYFIN_API_KEY_FILE', 'TMDB_API_KEY', 'ZONTV_KEYS_TOML']) vi.stubEnv(name, '')
  for (const [name, value] of Object.entries(env)) vi.stubEnv(name, value)
  return import('./settings.ts')
}
afterEach(() => vi.unstubAllEnvs())

const file = (name: string, text: string) => {
  const path = join(mkdtempSync(join(tmpdir(), 'zontv-')), name)
  writeFileSync(path, text)
  return path
}
const toml = () => file('config.toml', '[metadata]\ntmdb_api_key = "tmdb"\n[jellyfin]\nurl = "http://box:8096"\napi_key = "key"\n[other]\napi_key = "no"\n')

describe('keys', () => {
  it('are none without a setting', async () => {
    const s = await withEnv({})
    expect([s.jellyfinKey(), s.tmdbKey(), s.jellyfinSetting()]).toEqual([undefined, undefined, undefined])
  })
  it('come from a setting, then its file, then the keys file', async () => {
    const both = { JELLYFIN_API_KEY_FILE: file('key', 'from-file\n'), ZONTV_KEYS_TOML: toml() }
    expect((await withEnv({ JELLYFIN_API_KEY: 'set', ...both })).jellyfinKey()).toBe('set')
    expect((await withEnv(both)).jellyfinKey()).toBe('from-file')
  })
  it('come from the keys file, with the address', async () => {
    const s = await withEnv({ ZONTV_KEYS_TOML: toml() })
    expect([s.jellyfinKey(), s.tmdbKey(), s.jellyfinUrl()]).toEqual(['key', 'tmdb', 'http://box:8096'])
  })
})

describe('jellyfinSetting', () => {
  it('gets a scheme, and goes by its older name too', async () => {
    expect((await withEnv({ JELLYFIN_URL: '192.168.1.10:8096/' })).jellyfinSetting()).toBe('http://192.168.1.10:8096')
    expect((await withEnv({ JELLYFIN_PROXY_TARGET: 'http://localhost:8096' })).jellyfinSetting()).toBe('http://localhost:8096')
  })
})

describe('localPath', () => {
  it('follows the map, the longest folder first', async () => {
    const { localPath, readPathMap } = await withEnv({})
    const map = readPathMap('/media=/library; /media/tv=/shows ;D:\\films=/films')
    expect(localPath('/media/a.mkv', map)).toBe('/library/a.mkv')
    expect(localPath('/media/tv/b.mkv', map)).toBe('/shows/b.mkv')
    expect(localPath('/media2/a.mkv', map)).toBe('/media2/a.mkv')
    expect(localPath('d:\\Films\\Some Film\\c.mkv', map)).toBe('/films/Some Film/c.mkv')
  })
  it.skipIf(process.platform === 'win32')('takes a Windows path as WSL mounts it', async () => {
    const { localPath } = await withEnv({})
    expect(localPath('G:\\media\\a.mkv', [])).toBe('/mnt/g/media/a.mkv')
  })
})

describe('untilTime', () => {
  it('is the next time the clock says so', () => {
    const now = new Date(2026, 0, 1, 12, 0)
    expect(untilTime('13:30', now)).toBe(90 * 60_000)
    expect(untilTime('11:00', now)).toBe(23 * 60 * 60_000)
    expect(untilTime('12:00', now)).toBe(24 * 60 * 60_000)
    expect(untilTime('25:00', now)).toBeUndefined()
  })
})
