import { describe, expect, it, vi } from 'vitest'
import { clockSample } from './party'
import { stepFor } from './partyPlayer'

// Only the sums are tested: the session (which reads the page's address) isn't needed for them.
vi.mock('./session', () => ({ getApi: () => ({}), jellyfin: { deviceInfo: { id: 'device' } } }))

// Every member's player runs on these two sums: a sign or a rounding slip puts them all out of step.

describe('clockSample', () => {
  it('reads no offset from a round trip as long each way', () => {
    // Sent at 1000, there at 1050 by the same clock, answered 10 ms later, back at 1110.
    const sample = clockSample(1000, 1110, new Date(1050).toISOString(), new Date(1060).toISOString())
    expect(sample).toEqual({ roundTrip: 100, offset: 0 })
  })

  it('reads a server clock two seconds ahead as +2000', () => {
    const sample = clockSample(1000, 1110, new Date(3050).toISOString(), new Date(3060).toISOString())
    expect(sample).toEqual({ roundTrip: 100, offset: 2000 })
  })

  it('reads the server times with seven decimals', () => {
    const sample = clockSample(0, 100, '1970-01-01T00:00:02.0500000Z', '1970-01-01T00:00:02.0500000Z')
    expect(sample).toEqual({ roundTrip: 100, offset: 2000 })
  })
})

describe('stepFor', () => {
  const longAgo = Infinity

  it('plays on as it is when nearly in step', () => {
    expect(stepFor(0.02, longAgo)).toEqual({ kind: 'rate', rate: 1 })
    expect(stepFor(-0.02, longAgo)).toEqual({ kind: 'rate', rate: 1 })
  })

  it('plays a little faster when a little behind', () => {
    expect(stepFor(0.1, longAgo)).toEqual({ kind: 'rate', rate: 1.05 })
  })

  it('never plays more than 10% faster or slower', () => {
    expect(stepFor(1, longAgo)).toEqual({ kind: 'rate', rate: 1.1 })
    expect(stepFor(-1, longAgo)).toEqual({ kind: 'rate', rate: 0.9 })
  })

  it('jumps when far off, but not again straight after a jump', () => {
    expect(stepFor(4, longAgo)).toEqual({ kind: 'jump' })
    expect(stepFor(-4, longAgo)).toEqual({ kind: 'jump' })
    expect(stepFor(4, 5_000)).toEqual({ kind: 'rate', rate: 1.1 })
    expect(stepFor(4, 10_001)).toEqual({ kind: 'jump' })
  })
})
