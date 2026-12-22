import { describe, expect, it } from 'vitest'
import { coreWords } from './coreWords'
import { LOCKOUT_AFTER, signInWords, triesLeft, wrongPasswordCount } from './signIn'

describe('counting wrong passwords toward the lockout', () => {
  it('counts each wrong one, for the account whatever the case of its name or the way its address is typed', () => {
    let record = wrongPasswordCount(undefined, 'tv.example/jellyfin', 'Anna', true)
    record = wrongPasswordCount(record, 'https://tv.example/jellyfin/', ' anna ', true)
    expect(triesLeft(record, 'https://tv.example/jellyfin', 'ANNA')).toBe(LOCKOUT_AFTER - 2)
    // Another account, or the same name on another server: its own count.
    expect(triesLeft(record, 'https://tv.example/jellyfin', 'ben')).toBe(LOCKOUT_AFTER)
    expect(triesLeft(record, 'https://other.example', 'anna')).toBe(LOCKOUT_AFTER)
  })

  it('starts again after a right one, and leaves the others', () => {
    let record = wrongPasswordCount(undefined, 'https://tv.example', 'anna', true)
    record = wrongPasswordCount(record, 'https://tv.example', 'ben', true)
    const before = record
    record = wrongPasswordCount(record, 'https://tv.example', 'anna', false)
    expect(triesLeft(record, 'https://tv.example', 'anna')).toBe(LOCKOUT_AFTER)
    expect(triesLeft(record, 'https://tv.example', 'ben')).toBe(LOCKOUT_AFTER - 1)
    // The stored record isn't changed in place: the client writes what it's given back.
    expect(triesLeft(before, 'https://tv.example', 'anna')).toBe(LOCKOUT_AFTER - 1)
  })

  it('reads a record it can’t make sense of as none', () => {
    expect(triesLeft({ 'https://tv.example anna': 'x' as unknown as number }, 'https://tv.example', 'anna')).toBe(LOCKOUT_AFTER)
  })
})

describe('what a failed sign-in says', () => {
  const t = coreWords.en
  const form = { wrongPassword: 'Wrong.', unreachable: 'Nobody there.' }
  it('says how many tries are left after a wrong password', () => {
    expect(signInWords('wrongPassword', t, { ...form, triesLeft: 3 })).toEqual({ field: 'password', message: 'Wrong. 3 more tries before this profile is locked.' })
    expect(signInWords('wrongPassword', t, { ...form, triesLeft: 0 }).message).toMatch(/one too many/)
    expect(signInWords('wrongPassword', t, form)).toEqual({ field: 'password', message: 'Wrong.' })
  })
  it('says a refusal under the password, a failing or missing server under its address', () => {
    expect(signInWords('refused', t, form)).toEqual({ field: 'password', message: t.signIn.refused })
    expect(signInWords('serverError', t, form)).toEqual({ field: 'server', message: t.errors.other })
    expect(signInWords('unreachable', t, form)).toEqual({ field: 'server', message: 'Nobody there.' })
  })
})
