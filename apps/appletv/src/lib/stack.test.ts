import { describe, expect, it } from 'vitest'
import { popped, pushed, replaced, route } from './stack'

const names = (stack: { name: string }[]) => stack.map((r) => r.name)

describe('the screens over one another', () => {
  const main = [route('Main')]
  const title = pushed(main, route('Title', { id: 'a' }))

  it('go back one at a time, and never off the first', () => {
    expect(names(title)).toEqual(['Main', 'Title'])
    expect(popped(title)).toEqual(main)
    expect(popped(main)).toBe(main)
  })

  it('open once for a press that comes twice, and again for another title', () => {
    expect(pushed(title, route('Title', { id: 'a' }))).toBe(title)
    expect(pushed(title, route('Title', { id: 'b' }))).toHaveLength(3)
  })

  it('put the next episode in the last one’s place, as a screen of its own', () => {
    const watch = pushed(title, route('Watch', { id: 'e1' }))
    const next = replaced(watch, route('Watch', { id: 'e2' }))
    expect(names(next)).toEqual(['Main', 'Title', 'Watch'])
    expect(next.at(-1)?.key).not.toBe(watch.at(-1)?.key)
  })
})
