import { describe, expect, it } from 'vitest'
import { bcp47, isGerman } from './languages'

describe('language codes', () => {
  it.each([
    ['deu', 'de'],
    ['ger', 'de'],
    ['JPN', 'ja'],
    ['fre', 'fr'],
    ['en', 'en'],
    [null, 'und'],
    ['', 'und'],
  ])('%s is %s', (code, tag) => expect(bcp47(code)).toBe(tag))

  it('knows German by any of its codes', () => {
    for (const code of ['deu', 'ger', 'de', 'German']) expect(isGerman(code)).toBe(true)
    for (const code of ['eng', undefined, 'gsw']) expect(isGerman(code)).toBe(false)
  })
})
