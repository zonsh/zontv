import { describe, expect, it } from 'vitest'
import { normalizeServerUrl, onlyAtHome } from './server'

describe('a server address as typed', () => {
  it.each([
    // On the open internet: https.
    ['tv.example.com/jellyfin', 'https://tv.example.com/jellyfin'],
    ['  films.example.com/  ', 'https://films.example.com'],
    // At home: http.
    ['192.168.1.5:8096', 'http://192.168.1.5:8096'],
    ['mediabox:8096', 'http://mediabox:8096'],
    ['localhost:8096/jellyfin', 'http://localhost:8096/jellyfin'],
    ['jellyfin.local', 'http://jellyfin.local'],
    ['media.lan:8096', 'http://media.lan:8096'],
    ['box.home', 'http://box.home'],
    // A scheme given is kept.
    ['http://tv.example.com/', 'http://tv.example.com'],
    ['HTTPS://192.168.1.5:8920', 'HTTPS://192.168.1.5:8920'],
    ['', ''],
  ])('%s is %s', (typed, full) => expect(normalizeServerUrl(typed)).toBe(full))
})

describe('an address at home', () => {
  it.each([
    ['http://192.168.1.5:8096/jellyfin', true],
    ['jellyfin.local', true],
    ['http://nas:8096', true],
    ['http://films.example.com', false],
    ['films.example.com:8096', false],
  ])('%s: %s', (url, home) => expect(onlyAtHome(url)).toBe(home))
})
