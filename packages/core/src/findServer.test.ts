import { describe, expect, it } from 'vitest'
import { fakeApi } from './fakeApi'
import { findServer, isInsecure } from './findServer'

/** Answers as Jellyfin where `jellyfin` says so, with ZonTV's own page elsewhere. */
const asking = (jellyfin: (url: string) => boolean) => {
  const tried: string[] = []
  const createApi = (url: string) => {
    tried.push(url)
    return fakeApi(() => (jellyfin(url) ? { Id: 'x', ServerName: 'Home' } : '<!doctype html>')).api
  }
  return { tried, createApi }
}

describe('finding the server', () => {
  it('takes the address where Jellyfin answers, made whole', async () => {
    const { createApi, tried } = asking(() => true)
    expect(await findServer('tv.example.com/', createApi)).toEqual({ url: 'https://tv.example.com', name: 'Home' })
    expect(tried).toEqual(['https://tv.example.com'])
  })
  it('finds it under a ZonTV server’s /jellyfin', async () => {
    const { createApi } = asking((url) => url.endsWith('/jellyfin'))
    expect(await findServer('tv.example.com', createApi)).toMatchObject({ url: 'https://tv.example.com/jellyfin' })
  })
  it('says when nothing answers, or nothing was typed', async () => {
    expect(await findServer('tv.example.com', asking(() => false).createApi)).toBe('unreachable')
    expect(await findServer('  ', asking(() => true).createApi)).toBe('unreachable')
  })
  it('refuses plain http to the open internet, before asking anything', async () => {
    const { createApi, tried } = asking(() => true)
    expect(await findServer('http://tv.example.com', createApi)).toBe('insecure')
    expect(tried).toEqual([])
  })
  it('takes plain http at home and in a private network', () => {
    for (const url of ['http://192.168.1.20:8096', 'http://nas:8096', 'http://box.fritz.box', 'http://nas.tail1234.ts.net']) expect(isInsecure(url)).toBe(false)
    expect(isInsecure('https://tv.example.com')).toBe(false)
  })
})
