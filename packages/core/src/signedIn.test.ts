import { describe, expect, it } from 'vitest'
import { sessionOf, withLanguage, withoutCurrent, withSignIn, type SignedIn } from './signedIn'

const person = (userId: string) => ({ userId, userName: userId, accessToken: `${userId}-token` })
const nobody: SignedIn = { server: null, profiles: [], current: null }

describe('who is signed in on a device', () => {
  it('keeps several people of one server, the last signed in at its turn', () => {
    const both = withSignIn(withSignIn(nobody, 'https://a.example', person('anna')), 'https://a.example', person('ben'))
    expect(both.profiles.map((p) => p.userId)).toEqual(['anna', 'ben'])
    expect(sessionOf(both)).toMatchObject({ userId: 'ben', serverUrl: 'https://a.example' })
  })

  it('drops the last server’s people on another one', () => {
    const moved = withSignIn(withSignIn(nobody, 'https://a.example', person('anna')), 'https://b.example', person('ben'))
    expect(moved.profiles.map((p) => p.userId)).toEqual(['ben'])
  })

  it('hands over to the next one at a sign-out, and is nobody’s after the last', () => {
    const both = withSignIn(withSignIn(nobody, 'https://a.example', person('anna')), 'https://a.example', person('ben'))
    const one = withoutCurrent(both)
    expect(one.current).toBe('anna')
    expect(sessionOf(withoutCurrent(one))).toBeNull()
    // The server stays, for its address in the sign-in.
    expect(withoutCurrent(one).server?.remote).toBe('https://a.example')
  })

  it('changes one person’s language', () => {
    expect(withLanguage([person('anna'), person('ben')], 'ben', 'de').map((p) => p.language)).toEqual([undefined, 'de'])
  })
})
