import { describe, expect, it } from 'vitest'
import { OfflineError } from './errors'
import { afterPlayback, askNow, refreshWatchState } from './queryPolicy'

describe('after playback', () => {
  it('refreshes what shows progress, and marks the costly lists old', () => {
    const { now, later } = afterPlayback()
    for (const key of ['continue', 'item', 'episodes', 'nextUp', 'seasons', 'latest'] as const) expect(now.has(key)).toBe(true)
    expect(later.has('browse')).toBe(true)
    expect(now.has('browse')).toBe(false)
  })
})

describe('refreshing after playback', () => {
  it('asks again what shows progress, and only marks the costly lists', async () => {
    const calls: { refetchType?: 'none'; matches: string[] }[] = []
    const names = ['continue', 'item', 'browse', 'searchIndex', 'genres']
    await refreshWatchState({
      invalidateQueries: async ({ predicate, refetchType }) => {
        calls.push({ refetchType, matches: names.filter((name) => predicate({ queryKey: [name, 'x'] })) })
      },
    })
    expect(calls).toEqual([
      { refetchType: undefined, matches: ['continue', 'item'] },
      { refetchType: 'none', matches: ['browse', 'searchIndex'] },
    ])
  })
})

describe('asking now, for the start of a play', () => {
  const query = { queryKey: ['me', 'u'] as const, queryFn: async () => 'fetched' }
  const client = (cached?: string) => {
    const asked: { networkMode: string }[] = []
    return {
      asked,
      fetchQuery: async (options: { networkMode: 'always' }) => (asked.push(options), 'fetched'),
      getQueryData: () => cached,
    }
  }

  it('fetches online, whatever the network mode', async () => {
    const online = client('cached')
    await expect(askNow(online, query, true)).resolves.toBe('fetched')
    expect(online.asked).toMatchObject([{ networkMode: 'always' }])
  })

  it('offline, answers with what is cached', async () => {
    const offline = client('cached')
    await expect(askNow(offline, query, false)).resolves.toBe('cached')
    expect(offline.asked).toEqual([])
  })

  it('offline with nothing cached, fails at once, saying it was offline', async () => {
    await expect(askNow(client(), query, false)).rejects.toBeInstanceOf(OfflineError)
  })
})
