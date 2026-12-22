import type { MediaStream } from '@jellyfin/sdk/lib/generated-client/models'
import { describe, expect, it } from 'vitest'
import { audioAlways, audioDetail, labels, subtitleAlways, subtitleDetail, type TrackWords } from './trackLabels'
import { coreWords } from './coreWords'

const { en, de } = coreWords

const stream = (Index: number, Language: string, Title?: string, extra: Partial<MediaStream> = {}): MediaStream => ({ Index, Language, Title, ...extra })

describe('subtitle labels', () => {
  // As library managers name them: the language in itself, with a tag.
  const subs = [
    stream(4, 'eng', 'English'),
    stream(5, 'eng', 'English (Forced)', { IsForced: true }),
    stream(6, 'ger', 'Deutsch'),
    stream(7, 'ger', 'Deutsch (Signs & Songs)', { IsForced: true }),
    stream(8, 'spa', 'Español (Latinoamérica)'),
    stream(9, 'spa', 'Español'),
    stream(10, 'ara', 'العربية'),
  ]
  const of = (t: TrackWords) => [...labels(subs, subtitleDetail(t), t, subtitleAlways(t)).values()]

  it("says each in the viewer's language", () => {
    expect(of(en)).toEqual([
      'English',
      'English · Forced',
      'German',
      'German · Signs & Songs',
      'Latin American Spanish',
      'Spanish',
      'Arabic',
    ])
    expect(of(de)).toEqual([
      'Englisch',
      'Englisch · Nur Einblendungen',
      'Deutsch',
      'Deutsch · Signs & Songs',
      'Spanisch (Lateinamerika)',
      'Spanisch',
      'Arabisch',
    ])
  })

  it('tells two full tracks in one language apart, without their release groups', () => {
    const two = [stream(4, 'eng', 'English Full [Kaizoku]'), stream(5, 'eng', 'English Full [Erai]')]
    expect([...labels(two, subtitleDetail(en), en, subtitleAlways(en)).values()]).toEqual(['English · Full', 'English · Full 2'])
  })

  it('never gives two the same label', () => {
    const same = [stream(4, 'eng', 'English'), stream(5, 'eng', 'English')]
    expect(new Set(labels(same, subtitleDetail(en), en, subtitleAlways(en)).values()).size).toBe(2)
  })

  it('keeps an unknown language by its name', () => {
    expect([...labels([stream(4, 'und', 'Commentary subs')], subtitleDetail(en), en).values()]).toEqual(['Commentary subs'])
    expect([...labels([stream(4, 'und')], subtitleDetail(en), en).values()]).toEqual(['Unknown'])
  })
})

describe('audio labels', () => {
  it('says which is the original, always', () => {
    const audio = [stream(1, 'jpn', '日本語 [Original]'), stream(2, 'ger', 'Deutsch')]
    expect([...labels(audio, audioDetail(en), en, audioAlways(en)).values()]).toEqual(['Japanese · Original', 'German'])
    expect([...labels(audio, audioDetail(de), de, audioAlways(de)).values()]).toEqual(['Japanisch · Originalton', 'Deutsch'])
  })

  it('tells two in one language apart by codec and channels, and a commentary by its name', () => {
    const audio = [
      stream(1, 'eng', 'English', { Codec: 'truehd', ChannelLayout: '7.1', Profile: 'Dolby TrueHD + Dolby Atmos' }),
      stream(2, 'eng', 'English', { Codec: 'ac3', ChannelLayout: '5.1' }),
      stream(3, 'eng', 'Director’s Commentary', { Codec: 'ac3', ChannelLayout: 'stereo' }),
    ]
    expect([...labels(audio, audioDetail(en), en, audioAlways(en)).values()]).toEqual(['English · Atmos', 'English · AC3 5.1', 'English · Director’s Commentary'])
  })
})

/**
 * Real subtitle menus from the library (a sample of 600 titles, 2026-12-02): the file's language
 * code, its track name, F for forced and H for hearing impaired; and what the German menu says.
 */
describe('real menus', () => {
  const track = (spec: string, i: number): MediaStream => {
    const [Language, Title, ...flags] = spec.split('|')
    return { Index: i + 2, Language, Title: Title || undefined, IsForced: flags.includes('F'), IsHearingImpaired: flags.includes('H') }
  }
  const menu = (specs: string[], t = de) => [...labels(specs.map(track), subtitleDetail(t), t, subtitleAlways(t)).values()]

  it.each([
    // Frieren: a release's "Ger Full" beside forced German is just German.
    [['deu|Ger Full', 'deu|Forced|F'], ['Deutsch', 'Deutsch · Nur Einblendungen']],
    // A BD release: the group, the source and the format go; honorifics come from "enm".
    [
      ['deu|Deutsch - Vollständige Untertitel [GER BD] (PGS)', 'deu|Deutsch - Schild- und Liedtext [GER BD] (PGS)|F', 'eng|English - Signs & Songs [MTBB] (ASS)|F', 'eng|English - Full Subtitles [MTBB] (ASS)', 'enm|English - Full Subtitles (Honorific) [MTBB] (ASS)'],
      ['Deutsch', 'Deutsch · Nur Einblendungen', 'Englisch · Signs & Songs', 'Englisch · Vollständig', 'Englisch · Mit Ehrentiteln'],
    ],
    [['eng|Full [MTBB]', 'enm|Full (Honorifics) [MTBB]'], ['Englisch · Vollständig', 'Englisch · Mit Ehrentiteln']],
    // The language again in English is nothing new; a region is.
    [['fra|French (France)', 'fra|French (Forced)|F', 'deu|German', 'deu|German (Forced)|F'], ['Französisch · France', 'Französisch · Nur Einblendungen', 'Deutsch', 'Deutsch · Nur Einblendungen']],
    // Formats mean nothing to a viewer: the two are numbered.
    [['eng|Full PGS', 'eng|Full VobSub'], ['Englisch · Vollständig', 'Englisch · Vollständig 2']],
    [['eng|Signs & Songs|F', 'eng|Dialogue', 'eng|Dialogue (Closed Captions)'], ['Englisch · Signs & Songs', 'Englisch', 'Englisch · Für Hörgeschädigte']],
    [['eng|Forced|F', 'eng|', 'eng|Dubtitle'], ['Englisch · Nur Einblendungen', 'Englisch', 'Englisch · Zum Dub']],
    [['deu|German (Dub)', 'deu|German'], ['Deutsch · Zum Dub', 'Deutsch']],
    // A release's own count of its tracks reads as a number, not "(2)".
    [['eng|English', 'eng|English (2)', 'eng|English (3)'], ['Englisch', 'Englisch 2', 'Englisch 3']],
    // Sources before a stray ")" and groups in brackets go.
    [
      ['fra|CR ASS) French – Français', 'fra|CR SRT) French – Français [CC]|H', 'ara|FANSUB ASS) Arabic – العربية [REVIVE]', 'ara|FANSUB ASS) Arabic – العربية [Kiyoshiisubs]'],
      ['Französisch', 'Französisch · Für Hörgeschädigte', 'Arabisch', 'Arabisch 2'],
    ],
    [['eng|English [Full+Honorifics] (Lazier)', 'eng|English [Full] (Lazier)'], ['Englisch · Mit Ehrentiteln · Lazier', 'Englisch · Lazier']],
  ])('%j', (specs, expected) => expect(menu(specs)).toEqual(expected))

  it('never says Middle English', () => {
    expect(menu(['enm|Full (Honorifics) [MTBB]'], en)).toEqual(['English'])
    expect(menu(['eng|Full', 'enm|Full (Honorifics)'], en)).toEqual(['English · Full', 'English · Honorifics'])
  })

  it('reads the language from the name where the code says nothing', () => {
    expect(menu(['und|English', 'und|Deutsch'])).toEqual(['Englisch', 'Deutsch'])
  })
})
