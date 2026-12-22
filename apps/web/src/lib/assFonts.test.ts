import { describe, expect, it } from 'vitest'
import { fontFamiliesOf, fontsFor } from './assFonts'

const ASS = `[Script Info]
Title: Test

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour
Style: Default,Georgia,60,&H00FFFFFF
Style: Sign,@Arial Unicode MS,40,&H00FFFFFF

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
Dialogue: 0,0:00:01.00,0:00:02.00,Sign,,0,0,0,,{\\fnA-OTF Harucraft Std\\b1}Hello
Dialogue: 0,0:00:03.00,0:00:04.00,Default,,0,0,0,,{\\fn}Plain`

const file = (name: string) => ({ name })

describe('fontFamiliesOf', () => {
  it('reads the styles and the \\fn overrides', () => {
    expect(fontFamiliesOf(ASS).sort()).toEqual(['A-OTF Harucraft Std', 'Arial Unicode MS', 'Georgia'])
  })
})

describe('fontsFor', () => {
  // Frieren S1E1's attachments: the track uses Georgia and Arial Unicode MS.
  const frieren = ['Arial.ttf', 'Gandhi Sans Bold Italic.otf', 'Gandhi Sans Bold.otf', 'Gandhi Sans.otf', 'Georgia.ttf'].map(file)

  it('takes the files of the families used, and leaves the rest', () => {
    const { used, complete } = fontsFor(['Arial Unicode MS', 'Georgia'], frieren)
    expect(used.map((f) => f.name).sort()).toEqual(['Arial.ttf', 'Georgia.ttf'])
    expect(complete).toBe(true)
  })

  it('matches files named another way than the family', () => {
    const fonts = ['A-OTF-HarucraftStd-Heavy.otf', 'AMIRA-SEMIBOLD.OTF', 'AveriaSerif-Bold_0.ttf', 'Berlinsans-Roman_0.ttf', 'AP-OTF-KizaKinryouStd-Bol.otf', 'Other.ttf'].map(file)
    const { used, complete } = fontsFor(['A-OTF Harucraft Std', 'Amira', 'Averia Serif', 'Berlin Sans FB', 'KizaKinryou Std JJK B Strp'], fonts)
    expect(used.map((f) => f.name)).not.toContain('Other.ttf')
    expect(used).toHaveLength(5)
    expect(complete).toBe(true)
  })

  it('says when a family was not found', () => {
    expect(fontsFor(['Gisha'], frieren)).toEqual({ used: [], complete: false })
  })
})
