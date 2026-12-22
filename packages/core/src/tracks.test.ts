import type { MediaStream } from '@jellyfin/sdk/lib/generated-client/models'
import { describe, expect, it } from 'vitest'
import type { SubtitleChoice } from './trackChoice'
import { pickSubtitle, startingAudio, streamableAlternative, subtitleForAudio, subtitleKind } from './tracks'

const sub = (Title: string, extra: Partial<MediaStream> = {}): MediaStream => ({ Type: 'Subtitle', Title, ...extra })

describe('subtitleKind', () => {
  it.each([
    ['Deutsch (Signs & Songs)', 'signs'],
    ['English Signs', 'signs'],
    ['Erzwungen', 'signs'],
    ['English (Forced)', 'signs'],
    // German releases' name for signs and songs.
    ['Deutsch - Schild- und Liedtext [CR/Fuchs]', 'signs'],
    // A release saying its track is not the forced one.
    ['German (BD/PGS)(no forced)', 'full'],
    ['English Non-Forced', 'full'],
    ['English Full [Kaizoku]', 'full'],
    ['Deutsch', 'full'],
    // Words that only contain "sign" or "song" are full tracks.
    ['Design Notes', 'full'],
    ['Songbird Edition', 'full'],
    ['English SDH', 'sdh'],
    ['English CC', 'sdh'],
  ])('%s is %s', (title, kind) => {
    expect(subtitleKind(sub(title))).toBe(kind)
  })

  it('goes by the flags too', () => {
    expect(subtitleKind(sub('English', { IsForced: true }))).toBe('signs')
    expect(subtitleKind(sub('English', { IsHearingImpaired: true }))).toBe('sdh')
  })
})

describe('pickSubtitle', () => {
  const tracks: SubtitleChoice[] = [
    { language: 'en', forced: false, kind: 'full', title: 'English' },
    { language: 'de', forced: false, kind: 'full', title: 'Deutsch' },
    { language: 'de', forced: true, kind: 'signs', title: 'Deutsch (Signs & Songs)' },
    { language: 'ja', forced: true, kind: 'signs', title: '日本語 (Forced)' },
  ]

  it('keeps subtitles off once turned off in the show', () => {
    expect(pickSubtitle(tracks, 'de', 'off', 1)).toBe(-1)
  })

  it('keeps the kind last chosen', () => {
    expect(pickSubtitle(tracks, 'ja', { language: 'de', forced: true, kind: 'signs' })).toBe(2)
    expect(pickSubtitle(tracks, 'ja', { language: 'de', forced: false, kind: 'full' })).toBe(1)
  })

  it('takes the full ones when only those are left in the remembered language', () => {
    expect(pickSubtitle(tracks.slice(0, 2), 'ja', { language: 'de', forced: true, kind: 'signs' })).toBe(-1)
    expect(pickSubtitle([tracks[2]!], 'de', { language: 'de', forced: false, kind: 'full' })).toBe(0)
  })

  it("takes the server's pick with nothing remembered, else the audio's forced ones", () => {
    expect(pickSubtitle(tracks, 'de', undefined, 0)).toBe(0)
    expect(pickSubtitle(tracks, 'ja', undefined)).toBe(3)
    expect(pickSubtitle(tracks, 'en', undefined)).toBe(-1)
  })

  it('reads older memories that knew only forced or not', () => {
    expect(pickSubtitle(tracks, 'ja', { language: 'de', forced: true })).toBe(2)
  })
})

describe('the audio to start with', () => {
  const audio = (Index: number, Language: string, Channels: number, Title = ''): MediaStream => ({ Type: 'Audio', Index, Language, Channels, Title })
  const tracks = [audio(1, 'jpn', 2), audio(2, 'deu', 8), audio(3, 'deu', 6), audio(4, 'deu', 6, 'Kommentar')]

  it("swaps a 7.1 track for the same language's 5.1, not for a commentary", () => {
    expect(streamableAlternative(tracks, tracks[1]!)?.Index).toBe(3)
    expect(streamableAlternative(tracks, tracks[0]!)).toBeUndefined()
  })

  it("starts in the show's remembered language when the server picked another", () => {
    expect(startingAudio(tracks, 2, { audio: 'ja' })?.Index).toBe(1)
    expect(startingAudio(tracks, 1, { audio: 'ja' })).toBeUndefined()
    expect(startingAudio(tracks, 2, {})?.Index).toBe(3)
  })
})

describe('subtitles after another audio is chosen', () => {
  const subs: SubtitleChoice[] = [
    { language: 'en', forced: false, kind: 'full' },
    { language: 'de', forced: true, kind: 'signs' },
    { language: 'ja', forced: true, kind: 'signs' },
  ]
  it("swaps one audio's forced subtitles for the other's", () => {
    expect(subtitleForAudio(subs, 1, 'de', 'ja', false)).toBe(2)
  })
  it("turns on the new audio's forced ones where none showed", () => {
    expect(subtitleForAudio(subs, -1, 'de', 'ja', false)).toBe(2)
  })
  it('keeps subtitles chosen on purpose', () => {
    expect(subtitleForAudio(subs, 0, 'de', 'ja', false)).toBe(0)
  })
  it('keeps them off where the show has them off', () => {
    expect(subtitleForAudio(subs, -1, 'de', 'ja', true)).toBe(-1)
  })
})
