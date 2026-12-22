import { Readable } from 'node:stream'
import { describe, expect, it } from 'vitest'
import type { IncomingMessage } from 'node:http'
import { deviceName } from './clientHeader.ts'
import { filmIn, plainPath, Replace, withheld } from './swap.ts'

const through = async (pieces: string[], from: string, to: string) => {
  const parts: Buffer[] = []
  for await (const part of Readable.from(pieces.map((p) => Buffer.from(p))).pipe(new Replace(from, to))) parts.push(part as Buffer)
  return Buffer.concat(parts).toString('utf8')
}

describe('Replace', () => {
  const key = 'abcabcabd0123'
  const text = `über x=${key}&y ${key}${key} abcabc abcabcabcabd0123 ende – ab`
  const want = text.replaceAll(key, 'KEY')

  it('finds the key wherever the text is cut', async () => {
    const bytes = Buffer.from(text)
    for (let size = 1; size <= bytes.length; size++) {
      const pieces: Buffer[] = []
      for (let i = 0; i < bytes.length; i += size) pieces.push(bytes.subarray(i, i + size))
      const out: Buffer[] = []
      for await (const part of Readable.from(pieces).pipe(new Replace(key, 'KEY'))) out.push(part as Buffer)
      expect(Buffer.concat(out).toString('utf8')).toBe(want)
    }
  })

  it('leaves the rest as it is', async () => {
    expect(await through(['', 'nothing here'], key, 'KEY')).toBe('nothing here')
  })
})

describe('plainPath', () => {
  it('reads a path as a router does', () => {
    for (const url of ['/Auth/Keys', '/auth/keys/', '//Auth//Keys?x=1', '/Auth/%4beys', '/Users/../Auth/Keys', '/Users/%2e%2e/Auth/Keys']) expect(withheld(plainPath(url)), url).toBe(true)
    expect(withheld(plainPath('/Author/Keys'))).toBe(false)
    expect(plainPath('/%')).toBe('/%')
    expect(plainPath(undefined)).toBe('/')
  })
})

describe('deviceName', () => {
  const name = (agent: string, device = 'ZonTV%20Web') => deviceName({ headers: { authorization: `MediaBrowser Device="${device}"`, 'user-agent': agent } } as unknown as IncomingMessage)

  it('says what a device is, in words its owner knows', () => {
    expect(name('Mozilla/5.0 (Web0S; Linux/SmartTV) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36')).toBe('LG TV')
    expect(name('Mozilla/5.0 (Linux; Android 11; AFTKRT) AppleWebKit/537.36 Chrome/120.0 Safari/537.36')).toBe('Fire TV')
    expect(name('Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605.1.15 Version/19.0 Mobile/15E148 Safari/604.1')).toBe('iPhone · Safari')
    expect(name('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/143.0 Safari/537.36 Edg/143.0')).toBe('Windows · Edge')
    expect(name('Mozilla/5.0 (iPhone)', 'Anna%27s%20phone')).toBe("Anna's phone")
    expect(name('curl')).toBe('ZonTV Web')
  })
})

describe('filmIn', () => {
  it('finds the title however it is written', () => {
    const id = '2e87a9dd1a1ada271a207369488da779'
    for (const url of [`/Videos/${id}/stream.mkv?x=1`, `/videos/2E87A9DD-1a1a-da27-1a20-7369488da779/hls1/main/0.ts`, `//Videos//${id}/master.m3u8`, `/x/../Audio/${id}/universal`]) expect(filmIn(plainPath(url)), url).toBe(id)
    expect(filmIn(`/Items/${id}`)).toBeUndefined()
  })
})
