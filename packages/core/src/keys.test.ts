import { describe, expect, it } from 'vitest'
import { keys } from './keys'
import { itemOptions, meOptions } from './queries'

// React Query tells cache entries apart by the key as JSON, where a trailing undefined is a part
// of its own (null): the same test, so a key read by hand finds what the builder stored.
const hash = (key: readonly unknown[]) => JSON.stringify(key)
const nobody = () => {
  throw new Error('not asked')
}

describe('query keys', () => {
  it('are the same whether built by a query or read by a client', () => {
    expect(hash(itemOptions(nobody, 'x').queryKey)).toBe(hash(keys.item('x', undefined)))
    expect(hash(meOptions(nobody, 'u').queryKey)).toBe(hash(keys.me('u')))
  })

  it('tell a key with an undefined part from a shorter one', () => {
    expect(hash(keys.item('x', undefined))).not.toBe(hash(['item', 'x']))
  })

  it('ask for every part, and give the prefix by name', () => {
    // @ts-expect-error a short key is another cache entry
    keys.item('x')
    expect(keys.item.all()).toEqual(['item'])
    expect(keys.episodes('s', 'season', 'u')).toEqual(['episodes', 's', 'season', 'u'])
  })
})
