import type { MediaStream } from '@jellyfin/sdk/lib/generated-client/models'
import { describe, expect, it } from 'vitest'
import type { TrackChoice } from './trackChoice'
import { coreWords } from './coreWords'
import { afterAudioChange, audioOptions, startingTracks, subtitleOptions } from './trackPolicy'
import { subtitleChoiceOf } from './tracks'

const { de } = coreWords

const audio = (Index: number, Language: string, Title: string, Channels = 2): MediaStream => ({ Type: 'Audio', Index, Language, Title, Channels })
const sub = (Index: number, Language: string, Title: string, extra: Partial<MediaStream> = {}): MediaStream => ({ Type: 'Subtitle', Index, Language, Title, ...extra })

// An anime as library managers name it: Japanese and a German dub, subtitles in both kinds.
const anime = [
  audio(1, 'jpn', '日本語 [Original]'),
  audio(2, 'ger', 'Deutsch'),
  sub(3, 'ger', 'Deutsch'),
  sub(4, 'ger', 'Deutsch (Signs & Songs)', { IsForced: true }),
  sub(5, 'eng', 'English'),
  sub(6, 'eng', 'English (Signs & Songs)', { IsForced: true }),
]
const animeSubs = anime.filter((s) => s.Type === 'Subtitle')

// A film: a 7.1 track with the same language in 5.1, English SDH.
const film = [audio(1, 'eng', 'English', 8), audio(2, 'eng', 'English', 6), audio(3, 'ger', 'Deutsch', 6), sub(4, 'eng', 'English SDH', { IsHearingImpaired: true }), sub(5, 'ger', 'Deutsch')]
const filmSubs = film.filter((s) => s.Type === 'Subtitle')

describe('the tracks to start with', () => {
  it.each<[string, MediaStream[], MediaStream[], number | undefined, number | undefined, TrackChoice, { audioIndex: number | undefined; subtitle: number }]>([
    // The server picks Japanese with full English subtitles; nothing remembered: its pick stands.
    ['the server’s pick, nothing remembered', anime, animeSubs, 1, 5, {}, { audioIndex: 1, subtitle: 2 }],
    // The German dub remembered: the server's English pick was for Japanese, so German's forced ones.
    ['a remembered dub, not the server’s subtitles', anime, animeSubs, 1, 5, { audio: 'de' }, { audioIndex: 2, subtitle: 1 }],
    ['subtitles turned off in the show', anime, animeSubs, 1, 5, { audio: 'de', subtitle: 'off' }, { audioIndex: 2, subtitle: -1 }],
    ['the kind last chosen', anime, animeSubs, 1, undefined, { audio: 'ja', subtitle: { language: 'de', forced: false, kind: 'full' } }, { audioIndex: 1, subtitle: 0 }],
    ['the server’s audio in the remembered language', anime, animeSubs, 2, -1, { audio: 'de' }, { audioIndex: 2, subtitle: 1 }],
    // 7.1 swapped for the same language's 5.1: still the server's language, so its subtitle pick stands.
    ['7.1 swapped for 5.1', film, filmSubs, 1, 4, {}, { audioIndex: 2, subtitle: 0 }],
    ['no subtitles at all', film, [], 3, undefined, {}, { audioIndex: 3, subtitle: -1 }],
  ])('%s', (_, streams, subtitles, serverAudioIndex, serverSubtitleIndex, remembered, expected) => {
    const start = startingTracks({ streams, subtitles, serverAudioIndex, serverSubtitleIndex, remembered })
    expect({ audioIndex: start.audioIndex, subtitle: start.subtitle }).toEqual(expected)
  })

  it('says when the audio differs from the server’s', () => {
    expect(startingTracks({ streams: anime, subtitles: animeSubs, serverAudioIndex: 1, remembered: { audio: 'de' } }).swap?.Index).toBe(2)
    expect(startingTracks({ streams: anime, subtitles: animeSubs, serverAudioIndex: 1, remembered: {} }).swap).toBeUndefined()
  })
})

describe('after the audio changes', () => {
  const subtitles = animeSubs.map(subtitleChoiceOf)

  it.each<[string, number, string, string, TrackChoice | undefined, number]>([
    ['the new audio’s forced ones where none showed', -1, 'ja', 'de', {}, 1],
    ['one audio’s forced ones for the other’s', 1, 'de', 'en', {}, 3],
    ['subtitles chosen on purpose stay', 2, 'ja', 'de', {}, 2],
    ['off in the show stays off', -1, 'ja', 'de', { subtitle: 'off' }, -1],
  ])('%s', (_, shown, from, to, remembered, subtitle) => {
    expect(afterAudioChange({ subtitles, shown, from, to, remembered }).subtitle).toBe(subtitle)
  })

  it('remembers the audio, and the subtitles that came along', () => {
    expect(afterAudioChange({ subtitles, shown: -1, from: 'ja', to: 'de', remembered: {} }).remember).toEqual({ audio: 'de', subtitle: subtitles[1] })
    expect(afterAudioChange({ subtitles, shown: 2, from: 'ja', to: 'de', remembered: {} }).remember).toEqual({ audio: 'de' })
  })
})

describe('the menus', () => {
  it('labels audio in the file’s order', () => {
    expect(audioOptions(anime.filter((s) => s.Type === 'Audio'), de)).toEqual([
      { id: 1, label: 'Japanisch · Originalton', order: 0, language: 'ja' },
      { id: 2, label: 'Deutsch', order: 1, language: 'de' },
    ])
  })

  it('puts the viewer’s and the remembered languages first, then the audio’s', () => {
    const subs = [sub(3, 'ara', 'Arabic'), sub(4, 'eng', 'English'), sub(5, 'fre', 'French'), sub(6, 'ger', 'Deutsch'), sub(7, 'jpn', 'Japanese', { Codec: 'PGSSUB' })]
    const byOrder = (options: ReturnType<typeof subtitleOptions>) => [...options].sort((a, b) => a.order - b.order).map((o) => o.label)
    expect(byOrder(subtitleOptions(subs, de))).toEqual(['Deutsch', 'Arabisch', 'Englisch', 'Französisch', 'Japanisch'])
    expect(byOrder(subtitleOptions(subs, de, { audioLanguage: 'ja', remembered: { subtitle: { language: 'en', forced: false } } }))).toEqual([
      'Englisch',
      'Deutsch',
      'Japanisch',
      'Arabisch',
      'Französisch',
    ])
    expect(subtitleOptions(subs, de).find((o) => o.id === 7)).toMatchObject({ label: 'Japanisch', language: 'ja' })
  })
})
