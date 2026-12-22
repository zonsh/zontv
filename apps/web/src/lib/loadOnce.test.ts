import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { loadOnce } from './loadOnce'

// Every page and lazy part is asked for through this: a slip here shows as a blank page or a
// panel that never opens, and only on a flaky link.

describe('loadOnce', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('asks once and shares the answer with every caller', async () => {
    const load = vi.fn(() => Promise.resolve('page'))
    const get = loadOnce(load)
    await expect(Promise.all([get(), get()])).resolves.toEqual(['page', 'page'])
    await expect(get()).resolves.toBe('page')
    expect(load).toHaveBeenCalledTimes(1)
  })

  it('asks again once after a moment, and that answer is the one given', async () => {
    const load = vi.fn().mockRejectedValueOnce(new Error('first')).mockResolvedValueOnce('page')
    const got = loadOnce(load)()
    await vi.advanceTimersByTimeAsync(0)
    expect(load).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(1_000)
    await expect(got).resolves.toBe('page')
    expect(load).toHaveBeenCalledTimes(2)
  })

  it('fails after a second failure, and keeps no failure: the next ask starts over', async () => {
    const load = vi
      .fn()
      .mockRejectedValueOnce(new Error('first'))
      .mockRejectedValueOnce(new Error('second'))
      .mockResolvedValueOnce('page')
    const get = loadOnce(load)
    const got = get()
    const failed = expect(got).rejects.toThrow('second')
    await vi.advanceTimersByTimeAsync(1_000)
    await failed
    expect(load).toHaveBeenCalledTimes(2)
    await expect(get()).resolves.toBe('page')
    expect(load).toHaveBeenCalledTimes(3)
  })
})
