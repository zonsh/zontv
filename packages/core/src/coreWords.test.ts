import { describe, expect, it } from 'vitest'
import { coreWords } from './coreWords'

describe('a length as the player says it', () => {
  const { en, de } = coreWords

  it('leaves out the parts that are zero', () => {
    expect(en.playerControls.duration(3600)).toBe('1 hour')
    expect(en.playerControls.duration(3605)).toBe('1 hour 5 seconds')
    expect(en.playerControls.duration(2 * 3600 + 60)).toBe('2 hours 1 minute')
    expect(de.playerControls.duration(3600)).toBe('1 Stunde')
    expect(de.playerControls.duration(24 * 60 + 1)).toBe('24 Minuten 1 Sekunde')
  })

  it('says the seconds when nothing else is left', () => {
    expect(en.playerControls.duration(0)).toBe('0 seconds')
    expect(en.playerControls.duration(1)).toBe('1 second')
    expect(de.playerControls.duration(Number.NaN)).toBe('0 Sekunden')
    expect(de.playerControls.duration(-5)).toBe('0 Sekunden')
  })

  it('counts whole seconds', () => expect(en.playerControls.duration(59.9)).toBe('59 seconds'))
})

describe('what a search found, as a screen reader hears it', () => {
  it('says the term with the count, so the same count for a new term is heard', () => {
    expect(coreWords.en.search.foundFor(3, 'one punch')).toBe('3 results for “one punch”')
    expect(coreWords.en.search.foundFor(1, 'one piece')).toBe('1 result for “one piece”')
    expect(coreWords.de.search.foundFor(3, 'one punch')).toBe('3 Treffer für „one punch“')
  })
})
