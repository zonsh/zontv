import { MediaSegmentType } from '@jellyfin/sdk/lib/generated-client/models'
import { describe, expect, it } from 'vitest'
import { segmentsOf } from './segments'

describe('segments', () => {
  it('keeps the skippable ones, in milliseconds', () => {
    expect(
      segmentsOf([
        { Type: MediaSegmentType.Intro, StartTicks: 10_000_000, EndTicks: 900_000_000 },
        { Type: MediaSegmentType.Outro, StartTicks: 13_000_000_000, EndTicks: 14_000_000_000 },
        { Type: MediaSegmentType.Commercial, StartTicks: 0, EndTicks: 1 },
        { Type: MediaSegmentType.Recap, StartTicks: 0 },
      ]),
    ).toEqual([
      { kind: 'intro', startMs: 1_000, endMs: 90_000 },
      { kind: 'credits', startMs: 1_300_000, endMs: 1_400_000 },
    ])
  })
})
