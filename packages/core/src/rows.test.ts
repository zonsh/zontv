import { describe, expect, it } from 'vitest'
import { fakeApi } from './fakeApi'
import { browseAsks, homeRows, libraryPagesOptions, notContinuing, onceEach, pickFeatured, shownRows } from './rows'

const film = (Id: string, more = {}) => ({ Id, Type: 'Movie' as const, ...more })

describe('the rows of a page', () => {
  it('leave out what Continue watching shows, by its show', () => {
    const items = [film('a'), film('s1'), film('b')]
    expect(notContinuing(items, new Set(['s1']))?.map((i) => i.Id)).toEqual(['a', 'b'])
    // Not before that row is in: a card would vanish from under the focus.
    expect(notContinuing(items, undefined)).toBeUndefined()
  })

  it('show a title once, in the first row that has it', () => {
    const rows = onceEach([{ items: [film('a'), film('b')] }, { items: [film('b'), film('c')] }, { items: undefined }])
    expect(rows.map((r) => r.items?.map((i) => i.Id))).toEqual([['a', 'b'], ['c'], undefined])
  })

  it('feature a well rated title with a wide picture', () => {
    const art = { BackdropImageTags: ['t'] }
    expect(pickFeatured([film('a'), film('b', art), film('c', { ...art, CommunityRating: 8 })])?.Id).toBe('c')
    expect(pickFeatured([film('a'), film('b', art)])?.Id).toBe('b')
    expect(pickFeatured([film('a')])?.Id).toBe('a')
    expect(pickFeatured([])).toBeUndefined()
  })

  it('are drawn while they wait, and gone once empty', () => {
    const row = { key: 'k', title: 't' }
    expect(shownRows([{ ...row, items: undefined, loading: true }, { ...row, items: [], loading: false }])).toHaveLength(1)
  })
})

const t = {
  rows: { continueWatching: 'Continue', myList: 'Mine', because: (title: string) => `Because ${title}`, top: (kind: string) => `Top ${kind}`, newIn: (library: string) => `New in ${library}` },
  browse: { added: 'Added', rated: 'Rated' },
  genres: { Comedy: 'Komödie' },
}
const genre = (name: string, movies: number) => ({ name, variants: [name], movies, shows: 0 })
const answer = (items: ReturnType<typeof film>[] | undefined) => ({ data: items, isPending: !items })

describe('home', () => {
  const from = {
    watching: answer([film('a')]),
    favorites: answer([film('a'), film('b')]),
    last: [{ id: 'a', name: 'A' }],
    like: [answer([film('c')])],
    genres: [genre('Comedy', 9)],
    genreRows: [answer([film('a'), film('d')])],
    top: [answer([film('a')]), answer([])],
    libraries: [{ Id: 'l', Name: 'Films' }],
    latest: [answer(undefined)],
  }
  it('has its rows in order, with what is being watched only in the first (and in the Top 10)', () => {
    const rows = homeRows(t, from)
    expect(rows.map((r) => r.title)).toEqual(['Continue', 'Mine', 'Because A', 'Top movie', 'Komödie', 'Top series', 'New in Films'])
    expect(rows.map((r) => r.items?.map((i) => i.Id))).toEqual([['a'], ['b'], ['c'], ['a'], ['d'], [], undefined])
  })
  it('waits for Continue watching before it shows a title elsewhere', () => {
    const rows = homeRows(t, { ...from, watching: answer(undefined) })
    expect(rows[1]).toMatchObject({ items: undefined, loading: true })
  })
})

describe('a type’s page', () => {
  it('asks for the newest, the best rated and the genres with enough titles, the largest first', () => {
    expect(browseAsks('movie', [genre('Drama', 7), genre('War', 2), genre('Comedy', 9)], t).map((a) => a.title)).toEqual(['Added', 'Rated', 'Komödie', 'Drama'])
  })
})

describe('the library in pages', () => {
  it('asks on until every title is in', async () => {
    const { api, asked } = fakeApi(({ params }) => ({ Items: params.get('startIndex') === '0' ? [film('a'), film('b')] : [film('c')], TotalRecordCount: 3 }))
    const { queryFn, getNextPageParam } = libraryPagesOptions(() => ({ api, userId: 'u' }), { kind: 'movie', genres: ['Comedy'], sort: 'title' }, 'u')
    const first = await queryFn({ pageParam: 0 })
    expect(getNextPageParam(first)).toBe(2)
    expect(getNextPageParam(await queryFn({ pageParam: 2 }))).toBeUndefined()
    expect(asked[0]?.params.get('genres')).toBe('Comedy')
    expect(asked[0]?.params.get('includeItemTypes')).toBe('Movie')
  })
})
