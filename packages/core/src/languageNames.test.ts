import { afterEach, describe, expect, it, vi } from 'vitest'
import { languageDisplayName } from './languageNames'
import { audioOptions } from './trackPolicy'
import { coreWords } from './coreWords'

describe('a language’s name', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('is Intl’s where there is one', () => {
    expect(languageDisplayName('de', 'ja')).toBe('Japanisch')
    expect(languageDisplayName('en', 'qqq')).toBeUndefined()
  })

  it('is written out where Intl has no names, as in the phone and TV apps', () => {
    vi.stubGlobal('Intl', { ...Intl, DisplayNames: undefined })
    expect(languageDisplayName('en', 'de')).toBe('German')
    expect(languageDisplayName('de', 'pt-BR')).toBe('Brasilianisches Portugiesisch')
    expect(audioOptions([{ Index: 1, Type: 'Audio', Language: 'ger' }], coreWords.en).map((o) => o.label)).toEqual(['German'])
  })
})
