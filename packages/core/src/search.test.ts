import type { BaseItemDto } from '@jellyfin/sdk/lib/generated-client/models'
import { describe, expect, it } from 'vitest'
import { relatedTitles, relationsOf, searchResults, searchTitles, withPeople } from './search'

const title = (Name: string, more: Partial<BaseItemDto> = {}): BaseItemDto => ({ Id: Name.toLowerCase().replace(/\W+/g, '-'), Name, SortName: Name.toLowerCase(), ...more })
const names = (items: BaseItemDto[]) => items.map((item) => item.Name)

// Node's, for the time budgets: CPU time, which a busy machine's other work doesn't add to.
declare const process: { cpuUsage(): { user: number; system: number } }
function cpuMs(run: () => void): number {
  const before = process.cpuUsage()
  run()
  const after = process.cpuUsage()
  return (after.user - before.user + after.system - before.system) / 1000
}

const library = [
  title('Ant-Man'),
  title('Ant-Man and the Wasp'),
  title('The Avengers'),
  title('Avengers: Endgame'),
  title('Steins;Gate'),
  title('Der Herr der Ringe: Die Gefährten', { OriginalTitle: 'The Lord of the Rings: The Fellowship of the Ring' }),
  title('Shingeki no Kyojin', { OriginalTitle: '進撃の巨人' }),
  title('Pokémon'),
  title('Fast & Furious'),
  title('Die Straße'),
  title('Up'),
  title('Cars'),
]

describe('what a search finds by name', () => {
  it('ignores spaces and punctuation', () => {
    for (const query of ['antman', 'ant man', 'Ant-Man', 'ANT MAN!']) expect(searchTitles(query, library)[0]?.Name).toBe('Ant-Man')
  })

  it('ignores accents, ß and how & is written', () => {
    expect(names(searchTitles('pokemon', library))).toEqual(['Pokémon'])
    expect(names(searchTitles('strasse', library))).toEqual(['Die Straße'])
    expect(names(searchTitles('fast and furious', library))).toEqual(['Fast & Furious'])
  })

  it('lets a slip or two pass in a longer word', () => {
    expect(names(searchTitles('avngers', library))).toContain('The Avengers')
    // Two letters swapped.
    expect(names(searchTitles('aevngers', library))).toContain('Avengers: Endgame')
    expect(names(searchTitles('stein gate', library))).toEqual(['Steins;Gate'])
  })

  it('lets no slip pass in a word under four letters', () => {
    expect(searchTitles('upp', [title('Up')])).toEqual([])
    expect(searchTitles('cra', [title('Cars')])).toEqual([])
    expect(names(searchTitles('car', [title('Cars')]))).toEqual(['Cars'])
  })

  it('finds the words in any order', () => {
    expect(names(searchTitles('ringe herr', library))).toEqual(['Der Herr der Ringe: Die Gefährten'])
  })

  it('finds a title by its original name', () => {
    expect(names(searchTitles('fellowship', library))).toEqual(['Der Herr der Ringe: Die Gefährten'])
    expect(names(searchTitles('進撃', library))).toEqual(['Shingeki no Kyojin'])
  })

  it('puts the closer of two names first', () => {
    expect(names(searchTitles('ant', library))).toEqual(['Ant-Man', 'Ant-Man and the Wasp'])
    expect(names(searchTitles('avengers', library))).toEqual(['The Avengers', 'Avengers: Endgame'])
  })

  it('leaves near misses out', () => {
    // "cats" is one slip from "cars", but a title that is just the search stands far above it.
    expect(names(searchTitles('cars', [...library, title('Cats')]))).toEqual(['Cars'])
    // "Endgame" names one title outright; "The Avengers" doesn't come along on the shared word.
    expect(names(searchTitles('avengers endgame', library))).toEqual(['Avengers: Endgame'])
    expect(searchTitles('zzzz', library)).toEqual([])
  })

  it('finds nothing for nothing', () => {
    expect(searchTitles('', library)).toEqual([])
    expect(searchTitles(' - ', library)).toEqual([])
    expect(searchTitles('', [library[0]!])).toEqual([])
  })

  it('reads a long paste only as far as a name goes, and quickly', () => {
    const paste = 'Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor. '.repeat(20)
    const ms = cpuMs(() => {
      expect(searchTitles(paste, library)).toEqual([])
      expect(relatedTitles(paste, relationsOf(library))).toEqual([])
    })
    expect(ms).toBeLessThan(100)
  })
})

describe('what a search finds besides names', () => {
  const described = [
    title('The Dark Knight', { Studios: [{ Name: 'DC Entertainment' }], Tags: ['superhero'], Overview: 'Batman raises the stakes in his war on crime.' }),
    title('Iron Man', { Studios: [{ Name: 'Marvel Studios' }], Tags: ['superhero', 'mcu'], Overview: 'A billionaire builds a suit of armor.' }),
    title('Love Actually', { Studios: [{ Name: 'Working Title' }], Tags: ['washington dc'], Overview: 'Love, actually, is all around.' }),
    ...Array.from({ length: 40 }, (_, i) => title(`Romance ${i}`, { Overview: `A story of love number ${i}.` })),
  ]
  const relations = relationsOf(described)

  it('finds a studio, also by its start', () => {
    expect(relatedTitles('marvel', relations)).toEqual(['iron-man'])
    expect(relatedTitles('marv', relations)).toEqual(['iron-man'])
  })

  it('finds a keyword, two letters only as a studio', () => {
    expect(relatedTitles('superhero', relations)).toEqual(['the-dark-knight', 'iron-man'])
    expect(relatedTitles('dc', relations)).toEqual(['the-dark-knight'])
  })

  it('finds a rare word of a description, not a common one', () => {
    expect(relatedTitles('batman', relations)).toEqual(['the-dark-knight'])
    expect(relatedTitles('love', relations)).toEqual([])
  })

  it('puts the named first and the related after, each once', () => {
    const { named, related } = searchResults('iron', described, relations)
    expect(names(named)).toEqual(['Iron Man'])
    expect(related).toEqual([])
    expect(names(searchResults('marvel', described, relations).related)).toEqual(['Iron Man'])
    expect(searchResults('marvel', described).related).toEqual([])
  })
})

describe('a large library', () => {
  const words = ['night', 'star', 'king', 'blood', 'house', 'dragon', 'river', 'ghost', 'empire', 'moon', 'shadow', 'garden']
  const big = Array.from({ length: 2000 }, (_, i) => title(`${words[i % 12]} ${words[(i * 7) % 12]} ${words[(i * 5) % 11]} ${i}`))

  it('is searched within a frame or two', () => {
    let total = 0
    for (const query of ['av', 'dragn', 'shadow empire', 'lord of the rings']) {
      // The fastest of a few: the first one also reads the names.
      let fastest = Infinity
      for (let i = 0; i < 3; i++) fastest = Math.min(fastest, cpuMs(() => searchTitles(query, big)))
      total += fastest
    }
    // Generous, for a slow or busy machine: the four take about 10 ms on a desktop, and took over
    // a second before the names were kept and the slips table reused.
    expect(total).toBeLessThan(300)
    // The wall clock on a busy machine is another matter: no deadline for that.
  }, 60_000)

  it('is searched with what titles are about too, words that are in no name included', () => {
    const about = big.map((item, i) => ({ ...item, Studios: [{ Name: `${words[i % 7]} Studios` }], Tags: [words[i % 5]!, `${words[i % 3]} ${words[i % 4]}`], Overview: words.join(' ') }))
    const relations = relationsOf(about)
    let total = 0
    // Several words, most of whose letters no name has: what the skip on missing letters is for.
    for (const query of ['spider man', 'lord of the rings', 'zyx qwv', 'garden studios']) {
      let fastest = Infinity
      for (let i = 0; i < 3; i++) fastest = Math.min(fastest, cpuMs(() => searchResults(query, about, relations)))
      total += fastest
    }
    // Generous, as above: a phone's engine, without a JIT, is many times slower than a desktop.
    expect(total).toBeLessThan(300)
  }, 60_000)
})

describe('people in the search', () => {
  const items = [
    { Id: 'inception', Name: 'Inception', People: [{ Name: 'Leonardo DiCaprio', Type: 'Actor' }, { Name: 'Christopher Nolan', Type: 'Director' }] },
    { Id: 'wolf', Name: 'The Wolf of Wall Street', People: [{ Name: 'Leonardo DiCaprio', Type: 'Actor' }, { Name: 'Martin Scorsese', Type: 'Director' }] },
    { Id: 'other', Name: 'Other', People: [{ Name: 'Leonard Nimoy', Type: 'Actor' }] },
  ] as BaseItemDto[]
  const relations = relationsOf(items)
  it('finds the titles of an actor, by surname, slips and all', () => {
    expect(relatedTitles('dicaprio', relations)).toEqual(['inception', 'wolf'])
    expect(relatedTitles('dicarpio', relations)).toEqual(['inception', 'wolf'])
    expect(relatedTitles('leonardo dicap', relations)).toEqual(['inception', 'wolf'])
  })
  it('finds a director', () => {
    expect(relatedTitles('scorsese', relations)).toEqual(['wolf'])
  })
  it('needs every word of the search in the one name', () => {
    expect(relatedTitles('leonard nolan', relations)).toEqual([])
  })
  it('knows no people where the list came without them', () => {
    expect(relationsOf([{ Id: 'x', Name: 'X' }])[0]?.people).toBeUndefined()
  })
})

describe('people from elsewhere', () => {
  it('adds them to the titles named, and a near name is not the same person', () => {
    const relations = withPeople(relationsOf([{ Id: 'taxi', Name: 'Taxi Driver' }, { Id: 'x', Name: 'X', People: [{ Name: 'Joe Cortese', Type: 'Actor' }] }] as BaseItemDto[]), { taxi: ['Martin Scorsese', 'Robert De Niro'] })
    expect(relatedTitles('scorsese', relations)).toEqual(['taxi'])
    expect(relatedTitles('de niro', relations)).toEqual(['taxi'])
  })
})
