/**
 * Which of a file's fonts an ASS track uses. An anime MKV carries the fonts of all its tracks
 * (a median of 18, up to 174; one Death Note episode 46 MB), and a track uses a few of them: the
 * families its styles name and its \fn overrides switch to. Attachments are named by file, not by
 * family, so they are matched by name; a family that matches none leaves the rest to be fetched
 * after the subtitles have started (assSubtitles).
 */

/** The font families an ASS file asks for: its styles' Fontname, and every \fn override. */
export function fontFamiliesOf(ass: string): string[] {
  const families = new Set<string>()
  let format: string[] | undefined
  let inStyles = false
  for (const raw of ass.split(/\r?\n/)) {
    const line = raw.trim()
    if (line.startsWith('[')) {
      inStyles = /^\[V4\+? Styles\]/i.test(line)
      format = undefined
      continue
    }
    if (!inStyles) continue
    if (/^Format:/i.test(line)) format = line.slice(7).split(',').map((f) => f.trim().toLowerCase())
    else if (/^Style:/i.test(line) && format) {
      const name = line.slice(6).split(',')[format.indexOf('fontname')]
      if (name) families.add(clean(name))
    }
  }
  for (const match of ass.matchAll(/\\fn([^\\}]*)/g)) if (match[1]?.trim()) families.add(clean(match[1]))
  families.delete('')
  return [...families]
}

/** A vertical font's "@" prefix is the same family. */
const clean = (family: string) => family.trim().replace(/^@/, '')

/** Letters and digits only, lower case: "A-OTF-HarucraftStd-Heavy_0.otf" → "aotfharucraftstdheavy". */
const squash = (name: string) =>
  name
    .toLowerCase()
    .replace(/\.(ttf|otf|ttc|woff2?)\s*$/i, '')
    .replace(/_\d+$/, '')
    .replace(/[^\p{L}\p{N}]/gu, '')

/** Words too common in font names to tell families apart. */
const GENERIC = new Set(['std', 'pro', 'bold', 'regular', 'medium', 'light', 'heavy', 'black', 'italic', 'sans', 'serif', 'mono', 'stripped', 'font'])

/** A family's telling words (4 letters or more), for a file named another way ("Berlin Sans FB" → berlin). */
const wordsOf = (family: string) =>
  family
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w.length >= 4 && !GENERIC.has(w))

/**
 * The fonts a track needs, and whether every family it names was found among them: a family named
 * the same as a file, or sharing a telling word with one. `complete: false` means some family may
 * be in a file named otherwise (or be one the system has).
 */
export function fontsFor<F extends { name: string }>(families: string[], fonts: F[]): { used: F[]; complete: boolean } {
  const used = new Set<F>()
  let complete = true
  for (const family of families) {
    const name = squash(family)
    let found = fonts.filter((f) => {
      const file = squash(f.name)
      return !!file && !!name && (file.includes(name) || name.includes(file))
    })
    if (!found.length) {
      const words = wordsOf(family)
      found = fonts.filter((f) => words.some((w) => squash(f.name).includes(w)))
    }
    if (!found.length) complete = false
    for (const f of found) used.add(f)
  }
  return { used: [...used], complete }
}
