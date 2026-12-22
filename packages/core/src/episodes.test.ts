import { ItemFields, type BaseItemDto } from '@jellyfin/sdk/lib/generated-client/models'
import { describe, expect, it } from 'vitest'
import { defaultSeason, episodesAfter, fetchEpisodes, fetchSeasons, firstEpisode, firstRegular, laterOfItsKind, nextInOrder, onlySeason, orderSeasons, seasonEntries, shownSeason } from './episodes'
import { fakeApi, listParam } from './fakeApi'
import { coreWords } from './coreWords'

const { en } = coreWords

const season = (Id: string, IndexNumber: number, played = false): BaseItemDto => ({ Id, IndexNumber, Name: IndexNumber ? `Season ${IndexNumber}` : 'Specials', UserData: { Played: played } }) as BaseItemDto
const seasons = orderSeasons([season('s0', 0), season('s1', 1, true), season('s2', 2), season('s3', 3)])

describe('the season a show opens on', () => {
  it('puts specials last', () => expect(seasons.map((s) => s.Id)).toEqual(['s1', 's2', 's3', 's0']))

  it("is next up's season", () => {
    expect(defaultSeason(seasons, { SeasonId: 's3' })).toBe('s3')
    expect(defaultSeason(seasons, { SeasonId: 's0' })).toBe('s0')
  })
  it('else the first regular season not finished', () => {
    expect(defaultSeason(seasons, null)).toBe('s2')
    expect(defaultSeason(seasons, { SeasonId: 'elsewhere' })).toBe('s2')
  })
  it('else the first regular one, and specials only when there is nothing else', () => {
    expect(defaultSeason([season('s1', 1, true), season('s0', 0)], null)).toBe('s1')
    expect(defaultSeason([season('s0', 0)], null)).toBe('s0')
    expect(defaultSeason([], null)).toBeUndefined()
  })
  it('knows a show with one season', () => {
    expect(onlySeason([season('s1', 1), season('s0', 0)])).toBe('s1')
    expect(onlySeason(seasons)).toBeUndefined()
  })

  it('is the chosen one while the show has it', () => {
    const settled = { pending: false, data: { SeasonId: 's3' } }
    expect(shownSeason(seasons, 's1', settled)).toBe('s1')
    expect(shownSeason(undefined, 's1', { pending: true })).toBe('s1')
    expect(shownSeason(seasons, 'gone', settled)).toBe('s3')
  })
  it('else a lone season at once, else next up’s once it has answered', () => {
    expect(shownSeason([season('s1', 1), season('s0', 0)], undefined, { pending: true })).toBe('s1')
    expect(shownSeason(seasons, undefined, { pending: true })).toBeUndefined()
    expect(shownSeason(seasons, undefined, { pending: false, data: { SeasonId: 's3' } })).toBe('s3')
    expect(shownSeason(seasons, undefined, { pending: false, data: null })).toBe('s2')
  })
})

describe("a show's seasons", () => {
  it('come with their episode counts and no pictures, specials last', async () => {
    const { api, asked } = fakeApi(() => ({ Items: [season('s0', 0), season('s1', 1)] }))
    expect((await fetchSeasons({ api, userId: 'me' }, 'show')).map((s) => s.Id)).toEqual(['s1', 's0'])
    const [request] = asked
    expect(request?.path).toBe('/Shows/show/Seasons')
    expect(listParam(request!.params, 'fields')).toEqual(['ChildCount'])
    expect(request?.params.get('enableImages')).toBe('false')
    expect(request?.params.has('enableUserData')).toBe(false)
  })
})

describe('the season list', () => {
  it('names seasons and lists the loaded ones', () => {
    const episodes = new Map<string, BaseItemDto[]>([
      ['s1', [{ Id: 'e1', IndexNumber: 1, Name: 'One', RunTimeTicks: 24 * 60 * 10_000_000, UserData: { Played: true } } as BaseItemDto]],
      ['s2', [{ Id: 'e2', IndexNumber: 1, Name: 'Two', UserData: { PlayedPercentage: 25 } } as BaseItemDto]],
    ])
    const list = seasonEntries(seasons, episodes, en, (e) => `still/${e.Id}`)
    expect(list.map((s) => s.label)).toEqual(['Season 1', 'Season 2', 'Season 3', 'Specials'])
    expect(list[0]?.episodes).toEqual([{ id: 'e1', number: 1, title: 'One', description: undefined, image: 'still/e1', duration: '24 min.', progress: 1, played: true }])
    expect(list[1]?.episodes?.[0]?.progress).toBe(0.25)
    expect(list[2]?.episodes).toBeUndefined()
  })
})

describe('where Play starts with nothing next up', () => {
  const ep = (Id: string, ParentIndexNumber?: number) => ({ Id, ParentIndexNumber })
  it('is the first regular episode, after the specials the server lists first', () => {
    expect(firstRegular([ep('sp', 0), ep('e1', 1), ep('e2', 1)])?.Id).toBe('e1')
    // Its season unknown: regular.
    expect(firstRegular([ep('sp', 0), ep('x')])?.Id).toBe('x')
  })
  it('is a special where there is nothing else', () => {
    expect(firstRegular([ep('sp', 0)])?.Id).toBe('sp')
    expect(firstRegular([])).toBeUndefined()
    expect(firstRegular(undefined)).toBeUndefined()
  })
  it('is asked of the whole show, lean, for episodes there are files of', async () => {
    const { api, asked } = fakeApi(() => ({ Items: [ep('sp', 0), ep('e1', 1), ep('e2', 1)] }))
    expect((await firstEpisode({ api, userId: 'me' }, 'show'))?.Id).toBe('e1')
    expect(asked[0]?.path).toBe('/Shows/show/Episodes')
    expect(asked[0]?.params.has('seasonId')).toBe(false)
    expect(asked[0]?.params.get('isMissing')).toBe('false')
    expect(asked[0]?.params.get('enableImages')).toBe('false')
    expect(asked[0]?.params.get('enableUserData')).toBe('false')
  })
  it('is none for a show with no episodes', async () => {
    const { api } = fakeApi(() => ({ Items: [] }))
    expect(await firstEpisode({ api, userId: 'me' }, 'show')).toBeUndefined()
  })
})

describe('the episode after this one, for the player', () => {
  const ep = (Id: string, season: number, index: number): BaseItemDto => ({ Id, SeriesId: 'show', Type: 'Episode', ParentIndexNumber: season, IndexNumber: index })
  // As the server lists them from 1x01 on, a special aired between the first two episodes.
  const listed = [ep('e1', 1, 1), ep('sp1', 0, 1), ep('e2', 1, 2), ep('sp2', 0, 2), ep('e3', 1, 3)]

  it('is the next of its kind: a regular episode after a regular one, a special after a special', () => {
    expect(laterOfItsKind(listed[0]!, listed).map((e) => e.Id)).toEqual(['e2', 'e3'])
    expect(laterOfItsKind(listed[1]!, listed.slice(1)).map((e) => e.Id)).toEqual(['sp2'])
  })

  it('asks from this one on, for episodes there are files of, and is null after the last', async () => {
    const { api, asked } = fakeApi((a) => ({ Items: listed.slice(listed.findIndex((e) => e.Id === a.params.get('startItemId'))) }))
    const viewer = { api, userId: 'me' }
    expect((await nextInOrder(viewer, listed[0]!))?.Id).toBe('e2')
    expect((await nextInOrder(viewer, listed[3]!))).toBeNull()
    expect(asked[0]?.path).toBe('/Shows/show/Episodes')
    expect(asked[0]?.params.get('isMissing')).toBe('false')
    // A film, or an episode of no known show: nothing asked.
    expect(await nextInOrder(viewer, { Id: 'film', Type: 'Movie' })).toBeNull()
    expect(asked).toHaveLength(2)
  })

  it('lists as many as asked for, of its kind, with room for specials in between', async () => {
    const { api, asked } = fakeApi((a) => ({ Items: listed.slice(listed.findIndex((e) => e.Id === a.params.get('startItemId'))) }))
    const viewer = { api, userId: 'me' }
    expect((await episodesAfter(viewer, listed[0]!, { count: 2 })).map((e) => e.Id)).toEqual(['e2', 'e3'])
    expect((await episodesAfter(viewer, listed[0]!, { count: 1 })).map((e) => e.Id)).toEqual(['e2'])
    expect(asked[0]?.params.get('limit')).toBe('9')
    expect(asked[1]?.params.get('limit')).toBe('8')
    expect(await episodesAfter(viewer, { Id: 'film', Type: 'Movie' }, { count: 3 })).toEqual([])
    expect(asked).toHaveLength(2)
  })

  it('asks the fields wanted only of the episodes picked, not of the whole list', async () => {
    const { api, asked } = fakeApi((a) =>
      a.path === '/Items'
        ? // Answered out of order: the show's order is kept all the same.
          { Items: listParam(a.params, 'ids').reverse().map((id) => ({ ...listed.find((e) => e.Id === id), MediaSources: [{}] })) }
        : { Items: listed.slice(listed.findIndex((e) => e.Id === a.params.get('startItemId'))) },
    )
    const viewer = { api, userId: 'me' }
    const after = await episodesAfter(viewer, listed[0]!, { count: 2, fields: [ItemFields.MediaSources] })
    expect(after.map((e) => e.Id)).toEqual(['e2', 'e3'])
    expect(after.every((e) => e.MediaSources)).toBe(true)
    const [list, picked] = asked
    expect(list?.params.get('limit')).toBe('9')
    expect(list?.params.has('fields')).toBe(false)
    expect(picked?.path).toBe('/Items')
    expect(listParam(picked!.params, 'ids')).toEqual(['e2', 'e3'])
    expect(listParam(picked!.params, 'fields')).toEqual(['MediaSources'])
    // The last episode: nothing picked, nothing asked again.
    expect(await nextInOrder(viewer, listed[4]!, { fields: [ItemFields.MediaSources] })).toBeNull()
    expect(asked).toHaveLength(3)
  })

  it.each([
    [[ItemFields.Overview], 1],
    [[ItemFields.PrimaryImageAspectRatio], 1],
    [[ItemFields.MediaSources], 2],
    [[ItemFields.Overview, ItemFields.MediaStreams], 2],
  ])('asks %j in one request only where they are small', async (fields, requests) => {
    const { api, asked } = fakeApi((a) =>
      a.path === '/Items'
        ? { Items: listParam(a.params, 'ids').map((id) => listed.find((e) => e.Id === id)) }
        : { Items: listed.slice(listed.findIndex((e) => e.Id === a.params.get('startItemId'))) },
    )
    const after = await episodesAfter({ api, userId: 'me' }, listed[0]!, { count: 2, fields })
    expect(after.map((e) => e.Id)).toEqual(['e2', 'e3'])
    expect(asked).toHaveLength(requests)
    // Whichever way, the fields wanted are asked of the episodes kept.
    expect(listParam(asked[requests - 1]!.params, 'fields')).toEqual(fields)
  })
})

describe("a season's episodes", () => {
  it('come with their descriptions and pictures, or lean: neither', async () => {
    const { api, asked } = fakeApi(() => ({ Items: [{ Id: 'e1' }] }))
    const viewer = { api, userId: 'me' }
    expect((await fetchEpisodes(viewer, 'show', 's1')).map((e) => e.Id)).toEqual(['e1'])
    await fetchEpisodes(viewer, 'show', 's1', { lean: true })
    const [full, lean] = asked
    expect(full?.path).toBe('/Shows/show/Episodes')
    expect(full?.params.get('seasonId')).toBe('s1')
    expect(listParam(full!.params, 'fields')).toEqual(['Overview'])
    expect(full?.params.has('enableImages')).toBe(false)
    expect(lean?.params.get('seasonId')).toBe('s1')
    expect(lean?.params.has('fields')).toBe(false)
    expect(lean?.params.get('enableImages')).toBe('false')
  })

  it('asks only a card’s pictures, one of each, where told to', async () => {
    const { api, asked } = fakeApi(() => ({ Items: [] }))
    await fetchEpisodes({ api, userId: 'me' }, 'show', 's1')
    await fetchEpisodes({ api, userId: 'me' }, 'show', 's1', { images: 'card' })
    const [all, card] = asked
    expect(all?.params.has('enableImageTypes')).toBe(false)
    expect(all?.params.has('imageTypeLimit')).toBe(false)
    expect(listParam(card!.params, 'fields')).toEqual(['Overview'])
    expect(listParam(card!.params, 'enableImageTypes')).toEqual(['Primary', 'Thumb', 'Backdrop', 'Logo'])
    expect(card?.params.get('imageTypeLimit')).toBe('1')
  })
})
