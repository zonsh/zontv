import { existsSync } from 'node:fs'
import { join, parse } from 'node:path'

/** "film.srt", then "film (2).srt": a download never replaces a file. The page chooses the name, so only its last part counts. */
export function freeName(name: string, folder: string, taken: (file: string) => boolean = existsSync): string {
  const last = name.split(/[/\\]/).at(-1)!.replace(/[<>:"|?*]|\p{Cc}/gu, '').replace(/[. ]+$/, '')
  // Hidden files, and the names Windows keeps for its devices.
  const safe = !last || last.startsWith('.') || /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(last) ? 'download' : last
  const { name: stem, ext } = parse(safe)
  let file = join(folder, safe)
  for (let n = 2; taken(file); n++) file = join(folder, `${stem} (${n})${ext}`)
  return file
}
