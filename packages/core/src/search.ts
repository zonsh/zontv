import type { Api } from '@jellyfin/sdk'
import { BaseItemKind, ImageType, ItemFields, ItemSortBy, type BaseItemDto } from '@jellyfin/sdk/lib/generated-client/models'
import { getLibraryApi } from '@jellyfin/sdk/lib/utils/api/library-api'
import { idOf } from './ids'

interface Viewer {
  api: Api
  userId: string
}

/** What a search looks through: films and shows. */
const SEARCH_TYPES = [BaseItemKind.Movie, BaseItemKind.Series]

/**
 * Every film's and show's name, once and small, for the search to run on the device: the
 * server's own search only finds the name as typed ("ant man" misses "Ant-Man"). Only the poster's
 * tag comes along: the other pictures' tags and previews are a fifth of the list.
 */
export async function fetchSearchIndex({ api, userId }: Viewer, signal?: AbortSignal): Promise<BaseItemDto[]> {
  const { data } = await getLibraryApi(api).getItems(
    {
      userId,
      recursive: true,
      includeItemTypes: SEARCH_TYPES,
      sortBy: [ItemSortBy.SortName],
      fields: [ItemFields.PrimaryImageAspectRatio, ItemFields.OriginalTitle],
      enableImageTypes: [ImageType.Primary],
      imageTypeLimit: 1,
    },
    { signal },
  )
  return data.Items ?? []
}

/** What each title is known by besides its name (studios, keywords, description), for relatedTitles. */
export async function fetchSearchRelations({ api, userId }: Viewer, signal?: AbortSignal, { people = false }: { people?: boolean } = {}): Promise<Relations[]> {
  const { data } = await getLibraryApi(api).getItems(
    {
      userId,
      recursive: true,
      includeItemTypes: SEARCH_TYPES,
      sortBy: [ItemSortBy.SortName],
      // The cast is most of the answer: only where it's asked for (the ZonTV server keeps it).
      fields: [ItemFields.Studios, ItemFields.Tags, ItemFields.Overview, ...(people ? [ItemFields.People] : [])],
      enableImages: false,
      enableUserData: false,
    },
    { signal },
  )
  return relationsOf(data.Items ?? [])
}

/** Lowercase, without accents, and with every run of punctuation as one space: "Ant-Man" is "ant man". */
function words(text: string): string {
  return text
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/ß/g, 'ss')
    .replace(/&/g, ' and ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
}

/**
 * A search is read up to this many letters: past it no name in a library goes on, and a pasted
 * paragraph would cost every title a comparison its length squared on each keystroke.
 */
const MAX_QUERY = 64

/** A search starts at two letters: one matches nearly every title, and a list of all is no answer. */
export const SEARCH_MIN_LENGTH = 2

/**
 * How long the search index (fetchSearchIndex, fetchSearchRelations) counts as fresh: a search
 * session's keystrokes share one fetch, and a title added since shows up within minutes.
 */
export const SEARCH_INDEX_FRESH_MS = 5 * 60_000

/**
 * How long typing rests before the search runs: every title is searched on the device (on a
 * phone, the JS thread), so a search on each keystroke would make typing lag.
 */
export const SEARCH_DEBOUNCE_MS = 250

/**
 * A letter's bit in a mask of the letters a word has: a to z their own, the rest folded onto the
 * bits left. Two letters sharing a bit only makes the count of missing ones (missingLetters) lower,
 * never higher, so the skip it allows stays safe.
 */
function letterBit(code: number): number {
  return code >= 97 && code <= 122 ? 1 << (code - 97) : 1 << (26 + (code % 6))
}

function maskOf(text: string): number {
  let mask = 0
  for (let i = 0; i < text.length; i++) mask |= letterBit(text.charCodeAt(i))
  return mask
}

/** A search word's letters as bits, one per letter, for missingLetters. */
function bitsOf(text: string): Int32Array {
  const bits = new Int32Array(text.length)
  for (let i = 0; i < text.length; i++) bits[i] = letterBit(text.charCodeAt(i))
  return bits
}

/**
 * How many of the search's letters a name hasn't got at all, stopping past `limit`. Each costs at
 * least one slip (it has to be wrong or extra; a swap only moves letters the name has), so a name
 * missing more than the slips allowed can't match, and the slips table needn't be worked out.
 */
function missingLetters(bits: Int32Array, mask: number, limit: number): number {
  let missing = 0
  for (let i = 0; i < bits.length; i++) if (!(bits[i]! & mask) && ++missing > limit) break
  return missing
}

/** A search's words, once per search rather than once per title. */
interface Query {
  /** Its words, as one string. */
  text: string
  /** Without the spaces: "antman". */
  joined: string
  joinedBits: Int32Array
  list: string[]
  listBits: Int32Array[]
}

function readQuery(query: string): Query | undefined {
  const text = words(query).slice(0, MAX_QUERY).trim()
  if (!text) return undefined
  const joined = text.replace(/ /g, '')
  const list = text.split(' ')
  return { text, joined, joinedBits: bitsOf(joined), list, listBits: list.map(bitsOf) }
}

/** A name's words, worked out once per title and kept while the title is (the list stays the same between keystrokes). */
interface Name {
  joined: string
  /** The letters it has (maskOf). */
  mask: number
  list: string[]
  masks: number[]
}

const namesKept = new WeakMap<BaseItemDto, Name[]>()

function namesOf(item: BaseItemDto): Name[] {
  let names = namesKept.get(item)
  if (!names) {
    names = []
    for (const name of [item.Name, item.OriginalTitle]) {
      if (!name) continue
      const t = words(name)
      const list = t.split(' ')
      const joined = t.replace(/ /g, '')
      names.push({ joined, mask: maskOf(joined), list, masks: list.map(maskOf) })
    }
    namesKept.set(item, names)
  }
  return names
}

// Three rows of the slips table, reused: a search compares thousands of words per keystroke, and
// fresh arrays for each were most of its time (the garbage collector's).
let rows = [new Int32Array(64), new Int32Array(64), new Int32Array(64)] as const

/**
 * The fewest typing slips (a letter wrong, missing, extra, or two swapped) that make `query` the
 * start of `text` from `from` (up to `to`, its end by default), or `limit + 1` as soon as it's
 * clear there are more than `limit`: a row's fewest never drops in the rows after it. The stretch
 * is read in place, not cut out: a search runs this for every word of every name.
 */
function slipsAtStart(query: string, text: string, limit: number, from = 0, to = text.length): number {
  const n = Math.max(0, Math.min(to, text.length) - from)
  if (rows[0].length <= n) rows = [new Int32Array(n + 1), new Int32Array(n + 1), new Int32Array(n + 1)]
  let [before2, before, row] = rows
  for (let j = 0; j <= n; j++) before[j] = j
  let fewest = 0
  for (let i = 1; i <= query.length; i++) {
    const q = query.charCodeAt(i - 1)
    const qBefore = i > 1 ? query.charCodeAt(i - 2) : -1
    row[0] = i
    fewest = i
    for (let j = 1; j <= n; j++) {
      const t = text.charCodeAt(from + j - 1)
      // The cheapest of a letter extra, missing, or wrong (or right); compared inline, as
      // Math.min's calls were much of the time on a phone, whose engine runs without a JIT.
      let best = before[j]! + 1
      const missing = row[j - 1]! + 1
      if (missing < best) best = missing
      const kept = before[j - 1]! + (q === t ? 0 : 1)
      if (kept < best) best = kept
      if (i > 1 && j > 1 && q === text.charCodeAt(from + j - 2) && qBefore === t) {
        const swapped = before2[j - 2]! + 1
        if (swapped < best) best = swapped
      }
      row[j] = best
      if (best < fewest) fewest = best
    }
    if (fewest > limit) return limit + 1
    const spare = before2
    before2 = before
    before = row
    row = spare
  }
  return fewest
}

/** How many slips a word of this length may have and still be meant: none in a short one. */
const slipsAllowed = (length: number) => (length < 4 ? 0 : length < 7 ? 1 : length < 11 ? 2 : 3)

/** How well one word of a search matches one of a name, 0 (it doesn't) to 1. */
function wordScore(w: string, bits: Int32Array, tw: string, mask: number): number {
  const allowed = slipsAllowed(w.length)
  if (missingLetters(bits, mask, allowed) > allowed) return 0
  const s = slipsAtStart(w, tw, allowed)
  return s <= allowed ? 1 - s / w.length : 0
}

/**
 * How well a title answers a search, 0 (not at all) to about 1, by its name or its original one.
 * Spaces and punctuation don't count ("antman", "ant man", "spider-man"), nor does the order of
 * the words, and a slip or two in a longer word passes ("avngers", "stein gate"). A title that
 * starts with the search, or is no longer than it, comes first.
 */
function scoreOf(q: Query, item: BaseItemDto): number {
  const qLength = q.joined.length
  const allowed = slipsAllowed(qLength)
  let best = 0
  for (const { joined, mask, list, masks } of namesOf(item)) {
    // The search as one stretch of the name from one of its words on, the spaces aside (no longer
    // than the search with its slips); not at all where the name lacks too many of its letters.
    let slips = allowed + 1
    if (missingLetters(q.joinedBits, mask, allowed) <= allowed) {
      let at = 0
      for (const w of list) {
        const found = slipsAtStart(q.joined, joined, allowed, at, at + qLength + allowed)
        if (found < slips) slips = found
        if (!slips) break
        at += w.length
      }
    }
    let score = slips <= allowed ? 1 - slips / qLength : 0
    // Each word of the search, somewhere in the name: "ringe herr".
    if (!score && q.list.length > 1) {
      let sum = 0
      for (let i = 0; i < q.list.length; i++) {
        let found = 0
        for (let k = 0; k < list.length; k++) {
          const s = wordScore(q.list[i]!, q.listBits[i]!, list[k]!, masks[k]!)
          if (s > found) found = s
        }
        if (!found) {
          sum = 0
          break
        }
        sum += found
      }
      score = 0.9 * (sum / q.list.length)
    }
    if (!score) continue
    if (joined.startsWith(q.joined) || list.some((w) => w.startsWith(q.list[0] ?? ''))) score += 0.2
    // Of two names that both hold it, the one closer to just the search.
    score += 0.1 * (qLength / Math.max(qLength, joined.length))
    best = Math.max(best, score)
  }
  return best
}

/** Below the best match by more than this, a title is only a near miss, and stays out (scoreOf). */
const NEAR_MISS = 0.3

/** The titles that answer a search, best first. */
export function searchTitles(query: string, items: BaseItemDto[]): BaseItemDto[] {
  const q = readQuery(query)
  if (!q) return []
  const matches: { item: BaseItemDto; score: number }[] = []
  let best = 0
  for (const item of items) {
    const score = scoreOf(q, item)
    if (score <= 0) continue
    matches.push({ item, score })
    if (score > best) best = score
  }
  return matches
    .filter((m) => m.score >= best - NEAR_MISS)
    .sort((a, b) => b.score - a.score || (a.item.SortName ?? '').localeCompare(b.item.SortName ?? ''))
    .map((m) => m.item)
}

/**
 * A title's studios, keywords and description as words, for the search to find it by
 * (relatedTitles): each studio and keyword already split, as every search reads them so.
 */
export interface Relations {
  id: string
  studios: string[][]
  tags: string[][]
  overview: Set<string>
  /** Its leading cast and its directors, where the list was asked with them. */
  people?: string[][]
}

/** Of a title's cast, those billed first: a search for a name means a lead, not a passer-by. */
const LEADS = 12

/** Relations with the people named for each title (by id) where the list itself had none. */
export function withPeople(relations: Relations[], people: Record<string, string[]>): Relations[] {
  return relations.map((r) => {
    const names = people[r.id]
    return names?.length ? { ...r, people: [...(r.people ?? []), ...names.map((n) => words(n).split(' '))] } : r
  })
}

export function relationsOf(items: BaseItemDto[]): Relations[] {
  return items.map((item) => ({
    id: idOf(item),
    studios: (item.Studios ?? []).map((s) => words(s.Name ?? '').split(' ')),
    tags: (item.Tags ?? []).map((tag) => words(tag).split(' ')),
    overview: new Set(words(item.Overview ?? '').split(' ')),
    ...(item.People && {
      people: [...item.People.filter((p) => p.Type === 'Actor').slice(0, LEADS), ...item.People.filter((p) => p.Type === 'Director')].map((p) => words(p.Name ?? '').split(' ')),
    }),
  }))
}

/** Of the descriptions, at most this share may hold a word for it to say something ("batman", not "love"). */
const RARE = 0.03

/**
 * The titles a search is about without naming them: a person in them ("dicaprio", where the list
 * has the cast), a studio ("marvel", "dc"), a keyword from the
 * server's metadata ("superhero", "mcu"), or a rare word of the description ("batman" finds The
 * Dark Knight), as ids, the closest first. The words of the search follow each other in a studio
 * or keyword, the last may be the start of a studio's ("marv"); a description holds each of them.
 * Two letters only find a studio: "dc" is DC, not the keyword "washington dc".
 */
export function relatedTitles(query: string, relations: Relations[]): string[] {
  const read = readQuery(query)
  if (!read) return []
  const { text: q, list: qWords } = read
  const last = qWords.length - 1
  const phrase = (started: boolean) => (fw: string[]) => {
    return fw.some((_, at) =>
      qWords.every((w, i) => fw[at + i] === w || (started && i === last && w.length >= 4 && fw[at + i]?.startsWith(w))),
    )
  }
  // A person: each word of the search the start of a word of their name ("leonardo dicap"), or
  // the whole word with one slip in a longer one ("dicarpio"); two would make Cortese Scorsese.
  const nameWord = (w: string, pw: string) =>
    w === pw || (w.length >= 4 && pw.startsWith(w)) || (w.length >= 6 && Math.abs(pw.length - w.length) <= 1 && slipsAtStart(w, pw, 1) <= 1)
  const person = (name: string[]) => qWords.every((w) => name.some((pw) => nameWord(w, pw)))
  // German genitive or English plural: "Batmans", "zombies".
  const inOverview = (r: Relations, w: string) => r.overview.has(w) || r.overview.has(w + 's')
  const rare = qWords.every((w) => w.length >= 3 && relations.filter((r) => inOverview(r, w)).length <= Math.max(3, relations.length * RARE))

  return relations
    .map((r, order) => {
      const score = r.people?.some(person) || r.studios.some(phrase(true)) ? 3 : q.length >= 3 && r.tags.some(phrase(false)) ? 2 : rare && qWords.every((w) => inOverview(r, w)) ? 1 : 0
      return { id: r.id, score, order }
    })
    .filter((m) => m.score > 0)
    .sort((a, b) => b.score - a.score || a.order - b.order)
    .map((m) => m.id)
}

/** The titles by id, worked out once per list (the list stays the same between keystrokes). */
const byIdKept = new WeakMap<BaseItemDto[], Map<string, BaseItemDto>>()

function titlesById(titles: BaseItemDto[]): Map<string, BaseItemDto> {
  let byId = byIdKept.get(titles)
  if (!byId) {
    byId = new Map(titles.map((item) => [idOf(item), item]))
    byIdKept.set(titles, byId)
  }
  return byId
}

/**
 * What a search shows: the titles it names, best first, then those it's about without naming
 * them (relatedTitles), each title once. `relations` may still be on its way: the named come first.
 */
export function searchResults(query: string, titles: BaseItemDto[], relations?: Relations[]): { named: BaseItemDto[]; related: BaseItemDto[] } {
  const named = searchTitles(query, titles)
  if (!relations) return { named, related: [] }
  const seen = new Set(named.map(idOf))
  const byId = titlesById(titles)
  const related = relatedTitles(query, relations).flatMap((id) => (seen.has(id) ? [] : (byId.get(id) ?? [])))
  return { named, related }
}
