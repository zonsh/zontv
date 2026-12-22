import { describe, expect, it } from 'vitest'
import { pageBack, playerBack } from './back'

describe('Back on a page', () => {
  it('goes up from the rows, then to the menu, then Home, then out', () => {
    expect(pageBack({ zone: 'rows', home: false, hasTop: true })).toBe('toTop')
    expect(pageBack({ zone: 'top', home: false, hasTop: true })).toBe('toBar')
    expect(pageBack({ zone: 'bar', home: false, hasTop: true })).toBe('toHome')
    expect(pageBack({ zone: 'bar', home: true, hasTop: true })).toBe('leave')
  })
  it('goes straight to the menu where nothing stands above the rows', () => expect(pageBack({ zone: 'rows', home: true, hasTop: false })).toBe('toBar'))
})

describe('Back in the player', () => {
  it('closes a panel, then the controls, then the player', () => {
    expect(playerBack({ panel: true, controls: true })).toBe('closePanel')
    expect(playerBack({ panel: false, controls: true })).toBe('hideControls')
    expect(playerBack({ panel: false, controls: false })).toBe('close')
  })
})
