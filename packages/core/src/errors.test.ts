import { describe, expect, it, vi } from 'vitest'
import { describeProblem, OfflineError, playProblem, problemOf, quietly, shouldRetry, signInProblem } from './errors'
import type { ErrorWords } from './words'

const answered = (status: number) => ({ isAxiosError: true, response: { status } })

describe('what a failed request means', () => {
  it.each([
    [answered(401), 'signedOut'],
    [answered(403), 'forbidden'],
    [answered(404), 'notFound'],
    [answered(502), 'unreachable'],
    [answered(504), 'unreachable'],
    [answered(500), 'other'],
    [{ isAxiosError: true }, 'unreachable'],
    // fetch's own words: React Native, Chromium, Safari.
    [new TypeError('Network request failed'), 'unreachable'],
    [new TypeError('Failed to fetch'), 'unreachable'],
    [new TypeError('Load failed'), 'unreachable'],
    [new Error('boom'), 'other'],
    [new OfflineError(), 'offline'],
  ])('%o is %s', (error, problem) => expect(problemOf(error)).toBe(problem))

  it('notes a quiet failure without the request itself', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    quietly('reporting progress')({ ...answered(500), config: { url: '/Sessions?api_key=secret' } })
    expect(warn).toHaveBeenCalledWith('ZonTV: reporting progress failed (other, 500)')
    expect(String(warn.mock.calls[0])).not.toContain('secret')
    warn.mockRestore()
  })
})

describe('a failed sign-in', () => {
  it.each([
    [answered(401), 'wrongPassword'],
    [answered(403), 'refused'],
    [answered(500), 'serverError'],
    [answered(501), 'serverError'],
    // The proxy, for a server that's gone.
    [answered(502), 'unreachable'],
    [answered(503), 'unreachable'],
    [answered(504), 'unreachable'],
    // Something else at that address.
    [answered(404), 'unreachable'],
    [{ isAxiosError: true }, 'unreachable'],
    [new TypeError('Failed to fetch'), 'unreachable'],
  ])('%o is %s', (error, problem) => expect(signInProblem(error)).toBe(problem))
})

describe('asking again', () => {
  it.each([
    [answered(401), false],
    [answered(403), false],
    [answered(404), false],
    [answered(500), true],
    [answered(503), true],
    [{ isAxiosError: true }, true],
  ])('%o once more: %s', (error, again) => expect(shouldRetry(0, error)).toBe(again))

  it('only once', () => expect(shouldRetry(1, answered(500))).toBe(false))
})

describe('saying it', () => {
  const t: ErrorWords = {
    errors: { signedOut: 'out', unreachable: (s) => `no ${s}`, theServer: 'server', notFound: 'gone', forbidden: 'no', other: 'oops', offline: 'offline', retry: 'again' },
  }
  it('names the server where it is known', () => {
    expect(describeProblem({ isAxiosError: true }, t, { server: 'homeserver' })).toBe('no homeserver')
    expect(describeProblem({ isAxiosError: true }, t)).toBe('no server')
    expect(describeProblem(answered(500), t)).toBe('oops')
  })

  it('says a problem of no known kind the caller’s way, and only that one', () => {
    expect(describeProblem(answered(500), t, { other: 'didn’t play' })).toBe('didn’t play')
    expect(describeProblem(answered(404), t, { other: 'didn’t play' })).toBe('gone')
  })
})

describe('a request not sent, as the device is offline', () => {
  const t: ErrorWords = {
    errors: { signedOut: 'out', unreachable: (s) => `no ${s}`, theServer: 'server', notFound: 'gone', forbidden: 'no', other: 'oops', offline: 'offline', retry: 'again' },
  }
  it('says the device is offline, not that the server failed', () => expect(describeProblem(new OfflineError(), t)).toBe('offline'))
  it('is asked again', () => expect(shouldRetry(0, new OfflineError())).toBe(true))
})

describe('why a play couldn’t start', () => {
  const t = {
    errors: { signedOut: 'out', unreachable: (s: string) => `no ${s}`, theServer: 'server', notFound: 'gone', forbidden: 'no', other: 'oops', offline: 'offline', retry: 'again' },
    player: { cannotPlay: 'didn’t play' },
  }
  it('offline, says that whatever failed', () => {
    expect(playProblem(answered(500), t, { online: false })).toBe('offline')
    expect(playProblem({ isAxiosError: true }, t, { online: false, server: 'homeserver' })).toBe('offline')
  })
  it('online, says the problem, the server by name', () => {
    expect(playProblem({ isAxiosError: true }, t, { online: true, server: 'homeserver' })).toBe('no homeserver')
    expect(playProblem(answered(404), t, { online: true })).toBe('gone')
  })
  it('online, a problem of no known kind in the player’s words', () => expect(playProblem(answered(500), t, { online: true })).toBe('didn’t play'))
})
