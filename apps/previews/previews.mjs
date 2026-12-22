#!/usr/bin/env node
/**
 * ZonTV's preview clips: half a minute of every film and show in the library (a show's from its
 * first episode), 1080p, to play muted where a title is rested on, as Netflix does. The spot is
 * picked from a few early in the title (no spoilers), the one with most going on; HDR is mapped
 * to ordinary colour. Made once per title, again only when its file changes.
 *
 * It yields to anyone watching: before each clip it asks Jellyfin, and waits while something
 * plays. Run at night (zontv-previews.timer); --max=N makes at most N clips, --until=HH:MM stops then,
 * --only=text makes only those of titles named so, --redo=key,key makes those anew.
 *
 * A clip that shows what it shouldn't (nudity) or is dull: overrides.json beside the clips says
 * where to cut that title instead, by its key (the clip's file name), in seconds into the file:
 *   { "tv-42671": { "at": 900 }, "movie-1": { "none": true } }
 * `none`: no clip at all. A changed entry is followed on the next run.
 *
 * Settings, from the environment:
 *   JELLYFIN_URL           default http://localhost:8096
 *   JELLYFIN_API_KEY       or JELLYFIN_API_KEY_FILE, a file with it
 *   ZONTV_PATH_MAP         where Jellyfin's folders are here, if elsewhere: /media=/mnt/media;D:\tv=/tv
 *   ZONTV_LANGUAGE         whose sound a clip has where the file has it, default en-US
 *   ZONTV_PREVIEWS_DIR     where the clips go (default ~/.local/share/zontv/previews)
 */
import { execFile } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, renameSync, statSync, unlinkSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { jellyfinKey as readJellyfinKey, jellyfinUrl as readJellyfinUrl, language, localPath as local } from '../server/src/settings.ts'

const run = promisify(execFile)
const DIR = process.env.ZONTV_PREVIEWS_DIR ?? join(homedir(), '.local/share/zontv/previews')
const STATE = join(DIR, 'state.json')
const MANIFEST = join(DIR, 'previews.json')
const CLIP_S = 30
/** Where to look, as shares of the title's length: early, so nothing is given away. */
const FILM_SPOTS = [0.1, 0.16, 0.22, 0.28, 0.34]
/** In an episode, past a cold open and an anime's opening song. */
const EPISODE_SPOTS = [0.25, 0.35, 0.45, 0.55]
const PROBE_S = 6
const HEIGHT = 1080
/** Raised when how a clip is made changes: every clip is made anew once (at night, as ever). */
const RECIPE = 4
const WAIT_MS = 5 * 60_000

const OVERRIDES = join(DIR, 'overrides.json')

const args = Object.fromEntries(process.argv.slice(2).map((a) => a.replace(/^--/, '').split('=')))
const MAX = Number(args.max ?? Infinity)
/** --only=text: only titles whose name has it (a test). */
const ONLY = args.only?.toLowerCase()
/** --redo=key,key: only these titles (their clips' file names), whether or not they have a clip. */
const REDO = args.redo ? new Set(args.redo.split(',')) : undefined
const until = args.until ? (() => { const [h, m] = args.until.split(':').map(Number); const d = new Date(); d.setHours(h, m, 0, 0); if (d < new Date()) d.setDate(d.getDate() + 1); return d.getTime() })() : Infinity

const jellyfinUrl = readJellyfinUrl()
const jellyfinKey = readJellyfinKey()
if (!jellyfinKey) { console.error('previews: JELLYFIN_API_KEY missing'); process.exit(1) }

/** The household's language as files name it: ISO 639-2, which has two codes for some. */
const THREE_LETTERS = { cs: 'cze|ces', de: 'ger|deu', en: 'eng', es: 'spa', fr: 'fre|fra', it: 'ita', ja: 'jpn', ko: 'kor', nl: 'dut|nld', pl: 'pol', pt: 'por', ru: 'rus', sv: 'swe', tr: 'tur', zh: 'chi|zho' }
const LANGUAGE = language().slice(0, 2).toLowerCase()
const OWN_LANGUAGE = new RegExp(`^(${[LANGUAGE, THREE_LETTERS[LANGUAGE]].filter(Boolean).join('|')})$`, 'i')

async function jellyfin(path) {
  const res = await fetch(new URL(path, jellyfinUrl.replace(/\/?$/, '/')), {
    headers: { Authorization: `MediaBrowser Client="ZonTV previews", Device="ZonTV server", DeviceId="zontv-previews", Version="0.1.0", Token="${jellyfinKey}"` },
  })
  if (!res.ok) throw new Error(`Jellyfin ${path.split('?')[0]}: ${res.status}`)
  return res.json()
}

const SECOND_LANGUAGE = /\b(english|englisch|en|original)\b/i

async function titles() {
  const out = []
  for (const folder of await jellyfin('Library/VirtualFolders')) {
    if (!['movies', 'tvshows'].includes(folder.CollectionType) || !folder.ItemId) continue
    const { Items } = await jellyfin(`Items?ParentId=${folder.ItemId}&Recursive=true&IncludeItemTypes=Movie,Series&Fields=ProviderIds,Path&EnableImages=false&EnableUserData=false`)
    for (const item of Items ?? []) {
      const tmdb = item.ProviderIds?.Tmdb
      out.push({ id: item.Id, name: item.Name, type: item.Type, path: item.Path, runtime: item.RunTimeTicks, key: tmdb ? `${item.Type === 'Series' ? 'tv' : 'movie'}-${tmdb}` : `item-${item.Id}`, second: SECOND_LANGUAGE.test(folder.Name ?? '') })
    }
  }
  return out
}

/** The file a title's clip is cut from: the film's own, or the show's first regular episode. */
async function sourceOf(title) {
  if (title.type !== 'Series') return title.path && { path: local(title.path), seconds: (title.runtime ?? 0) / 1e7, spots: FILM_SPOTS }
  const { Items } = await jellyfin(`Items?ParentId=${title.id}&Recursive=true&IncludeItemTypes=Episode&Fields=Path&SortBy=ParentIndexNumber,IndexNumber&EnableImages=false&EnableUserData=false&Limit=40`)
  const first = (Items ?? []).find((e) => e.ParentIndexNumber >= 1 && e.Path && e.LocationType !== 'Virtual')
  return first && { path: local(first.Path), seconds: (first.RunTimeTicks ?? 0) / 1e7, spots: EPISODE_SPOTS }
}

async function someoneWatching() {
  const sessions = await jellyfin('Sessions?activeWithinSeconds=600')
  return sessions.some((s) => s.NowPlayingItem && !s.PlayState?.IsPaused)
}

async function probe(path) {
  const { stdout } = await run('ffprobe', ['-v', 'error', '-show_entries', 'stream=index,codec_type,width,height,color_transfer,field_order,sample_aspect_ratio:stream_side_data=dv_profile:stream_tags=language', '-of', 'json', path], { maxBuffer: 1 << 24 })
  const streams = JSON.parse(stdout).streams ?? []
  const video = streams.find((s) => s.codec_type === 'video')
  const audio = streams.filter((s) => s.codec_type === 'audio')
  const own = audio.findIndex((s) => OWN_LANGUAGE.test(s.tags?.language ?? ''))
  const [sw, sh] = (video?.sample_aspect_ratio ?? '').split(':').map(Number)
  return {
    // Dolby Vision's own colours (profile 5), without ordinary HDR's under them: read as anything
    // else, faces are purple and green.
    dolby: !!video?.side_data_list?.some((d) => d.dv_profile === 5),
    hdr: ['smpte2084', 'arib-std-b67'].includes(video?.color_transfer),
    interlaced: ['tt', 'bb', 'tb', 'bt'].includes(video?.field_order),
    // A DVD's pixels aren't square: 720x576 stands for 1024x576.
    pixel: sw > 0 && sh > 0 ? sw / sh : 1,
    width: video?.width ?? 0,
    height: video?.height ?? 0,
    audio: audio.length ? Math.max(0, own) : -1,
  }
}

/** How much goes on from `at`: cuts and movement, and how bright it is (a dark scene shows little). */
async function liveliness(path, at) {
  try {
    const { stderr } = await run('nice', ['-n', '19', 'ffmpeg', '-hide_banner', '-nostats', '-ss', String(at), '-i', path, '-t', String(PROBE_S), '-an', '-sn', '-vf', "scale=192:-2,select='gt(scene,0)',metadata=print", '-f', 'null', '-'], { maxBuffer: 1 << 26, timeout: 120_000 })
    const scenes = [...stderr.matchAll(/lavfi\.scene_score=([\d.]+)/g)].map((m) => Number(m[1]))
    const motion = scenes.reduce((a, b) => a + b, 0) / Math.max(1, scenes.length)
    const cuts = scenes.filter((s) => s > 0.3).length
    const { stderr: luma } = await run('nice', ['-n', '19', 'ffmpeg', '-hide_banner', '-nostats', '-ss', String(at + PROBE_S / 2), '-i', path, '-frames:v', '1', '-an', '-sn', '-vf', 'scale=192:-2,signalstats,metadata=print', '-f', 'null', '-'], { maxBuffer: 1 << 24, timeout: 120_000 })
    const yavg = Number(luma.match(/lavfi\.signalstats\.YAVG=([\d.]+)/)?.[1] ?? 0)
    return motion * 40 + Math.min(cuts, 4) + (yavg < 40 ? -3 : yavg / 60)
  } catch {
    return -Infinity
  }
}

/** Where the picture lies in each of some frames from `at` on: [left, right, top, bottom] black, a dark frame left out. */
async function edges(path, at, seconds, frames, { width, height }) {
  try {
    // Black as a share of the range (0.1), not a level: 10-bit HDR's black is 64, above any fixed 8-bit one.
    const { stderr } = await run('nice', ['-n', '19', 'ffmpeg', '-hide_banner', '-nostats', '-ss', String(at), '-i', path, '-t', String(seconds), '-an', '-sn', '-vf', `fps=${frames / seconds},cropdetect=limit=0.1:round=2:skip=0:reset=1`, '-f', 'null', '-'], { maxBuffer: 1 << 26, timeout: 180_000 })
    return [...stderr.matchAll(/x1:(-?\d+) x2:(-?\d+) y1:(-?\d+) y2:(-?\d+)/g)]
      .map((m) => m.slice(1).map(Number))
      .map(([x1, x2, y1, y2]) => [x1, width - 1 - x2, y1, height - 1 - y2])
      .filter(([l, r, t, b]) => l + r < width * 0.6 && t + b < height * 0.6)
  } catch {
    return []
  }
}

/**
 * The bar on two facing sides, from what each frame shows: black on both by the same amount, and by
 * that same amount in at least `share` of the frames (within a few pixels). A dark scene's black
 * edges differ from side to side and frame to frame; a bar doesn't.
 */
function barOf(pairs, size, share) {
  const even = pairs.filter(([a, b]) => Math.min(a, b) > size * 0.015 && Math.abs(a - b) <= size * 0.012).map(([a, b]) => Math.max(a, b))
  let best = { count: 0, bar: 0 }
  for (const bar of even) {
    const near = even.filter((other) => Math.abs(other - bar) <= size * 0.005)
    if (near.length > best.count || (near.length === best.count && bar > best.bar)) best = { count: near.length, bar: Math.max(...near) }
  }
  return pairs.length >= 4 && best.count >= pairs.length * share ? best.bar : 0
}

/**
 * The picture without the black bars it is stored with (crop=w:h:x:y), so a card or banner fills
 * with picture; none where there are none. Above and below: as the clip itself has them, some of
 * the time is enough (a film shot partly for IMAX changes its height from scene to scene). At the
 * sides (an old show, 4:3): only where the whole title has them, as a dark scene reads as bars there.
 */
async function barsOf(path, at, seconds, video) {
  const clip = await edges(path, at, CLIP_S, 30, video)
  const y = barOf(clip.map(([, , t, b]) => [t, b]), video.height, 0.2)
  let x = barOf(clip.map(([l, r]) => [l, r]), video.width, 0.5)
  if (x) {
    const all = []
    for (const share of [0.15, 0.3, 0.45, 0.6, 0.75]) all.push(...(await edges(path, Math.round(seconds * share), 10, 5, video)))
    x = barOf(all.map(([l, r]) => [l, r]), video.width, 0.5)
  }
  if (!x && !y) return undefined
  // A little into the picture: an old show's edge is soft.
  const [dx, dy] = [x && x + 4, y && y + 2].map((n) => Math.ceil(n / 2) * 2)
  return `crop=${video.width - 2 * dx}:${video.height - 2 * dy}:${dx}:${dy}`
}

async function cut(source, out, set) {
  const video = await probe(source.path)
  let best = { at: source.seconds * source.spots[0], score: -Infinity }
  if (set?.at != null) best = { at: set.at, score: 0 }
  else
    for (const share of source.spots) {
      const at = Math.round(source.seconds * share)
      const score = await liveliness(source.path, at)
      if (score > best.score) best = { at, score }
    }
  const crop = await barsOf(source.path, best.at, source.seconds, video)
  const { audio } = video
  // Made small first: mapping HDR's colours at 4K costs five times as much. Square pixels from here on.
  const small = `scale=w=trunc(iw*${video.pixel}*${HEIGHT}/ih/2)*2:h=${HEIGHT}:flags=lanczos,setsar=1`
  const sdr = 'zscale=t=linear:npl=100,format=gbrpf32le,zscale=p=bt709,tonemap=mobius:param=0.3:desat=0,zscale=t=bt709:m=bt709:r=tv'
  // Dolby Vision's own colours to ordinary HDR's (libplacebo, on the processor: slow), then as any HDR.
  const dolby = 'libplacebo=apply_dolbyvision=1:colorspace=bt2020nc:color_primaries=bt2020:color_trc=smpte2084:range=tv:format=yuv420p10'
  const vf = [
    video.interlaced && 'bwdif=mode=send_frame',
    crop,
    small,
    video.dolby && dolby,
    (video.dolby || video.hdr) && sdr,
    // Exactly 16:9 at the end (a wide film's sides, a 4:3 one's top and bottom): a TV draws video on
    // its own plane, which ignores object-fit, so anything else showed with bars inside the frame.
    'crop=min(iw\\,1920):min(ih\\,trunc(iw*9/32)*2)',
    'format=yuv420p',
    `fade=t=in:d=0.6,fade=t=out:st=${CLIP_S - 1}:d=1`,
  ]
    .filter(Boolean)
    .join(',')
  const tmp = `${out}.part.mp4`
  await run('nice', ['-n', '19', 'ffmpeg', '-v', 'error', '-y', ...(video.dolby ? ['-init_hw_device', 'vulkan=vk:llvmpipe', '-filter_hw_device', 'vk'] : []), '-ss', String(best.at), '-i', source.path, '-t', String(CLIP_S),
    '-map', '0:v:0', ...(audio >= 0 ? ['-map', `0:a:${audio}`, '-c:a', 'aac', '-b:a', '96k', '-ac', '2', '-af', `afade=t=in:d=0.6,afade=t=out:st=${CLIP_S - 1.5}:d=1.5`] : []),
    '-vf', vf, '-c:v', 'libx264', '-preset', 'fast', '-crf', '20', '-profile:v', 'high', '-maxrate', '8M', '-bufsize', '16M', '-sn', '-dn', '-map_chapters', '-1', '-movflags', '+faststart', '-threads', '4', tmp], { timeout: (video.dolby ? 90 : 15) * 60_000 })
  renameSync(tmp, out)
  return { ...best, crop }
}

mkdirSync(DIR, { recursive: true })
const state = existsSync(STATE) ? JSON.parse(readFileSync(STATE, 'utf8')) : {}
const overrides = existsSync(OVERRIDES) ? JSON.parse(readFileSync(OVERRIDES, 'utf8')) : {}
const save = () => { writeFileSync(`${STATE}.tmp`, JSON.stringify(state, null, 1)); renameSync(`${STATE}.tmp`, STATE) }

const all = await titles()
// One clip per title, from the main library's file where it has one.
const byKey = new Map()
for (const t of all) { const now = byKey.get(t.key); if (!now || (now.second && !t.second)) byKey.set(t.key, t) }

// Which Jellyfin items have a clip (every item of a title: both languages share one), written
// after each clip, so the server offers it at once.
function writeManifest() {
  const manifest = {}
  for (const t of all) if (state[t.key] && !overrides[t.key]?.none && existsSync(join(DIR, `${t.key}.mp4`))) manifest[t.id] = `${t.key}.mp4`
  writeFileSync(`${MANIFEST}.tmp`, JSON.stringify({ version: 1, clips: manifest }))
  renameSync(`${MANIFEST}.tmp`, MANIFEST)
  return Object.keys(manifest).length
}

let made = 0
let missing = 0
for (const [key, title] of byKey) {
  if (made >= MAX || Date.now() > until) break
  const set = overrides[key]
  if (set?.none) continue
  if (REDO && !REDO.has(key)) continue
  if (ONLY && !title.name.toLowerCase().includes(ONLY)) continue
  try {
    const source = await sourceOf(title)
    if (!source?.seconds) continue
    if (!existsSync(source.path)) {
      // Said once: with the folders not where Jellyfin has them, it would be every title.
      if (!missing++) console.error(`previews: no file at ${source.path} here. Jellyfin's folders have to be readable for the clips; if they are elsewhere, set ZONTV_PATH_MAP`)
      continue
    }
    const stamp = `${source.path}|${statSync(source.path).size}|${RECIPE}${set ? `|${JSON.stringify(set)}` : ''}`
    const out = join(DIR, `${key}.mp4`)
    if (!REDO && state[key]?.stamp === stamp && existsSync(out)) continue
    while (await someoneWatching()) {
      if (Date.now() > until) break
      console.log('previews: someone is watching, waiting')
      await new Promise((r) => setTimeout(r, WAIT_MS))
    }
    if (Date.now() > until) break
    const started = Date.now()
    const best = await cut(source, out, set)
    state[key] = { stamp, at: best.at, crop: best.crop, made: new Date().toISOString() }
    save()
    writeManifest()
    made++
    console.log(`previews: ${title.name} at ${Math.round(best.at / 60)}m${best.crop ? `, ${best.crop}` : ''} in ${Math.round((Date.now() - started) / 1000)}s`)
  } catch (err) {
    console.error(`previews: ${title.name}:`, err.message?.split('\n')[0])
    try { unlinkSync(join(DIR, `${key}.mp4.part.mp4`)) } catch {}
  }
}

console.log(`previews: ${made} made, ${writeManifest()} items with a clip${missing ? `, ${missing} with no file here` : ''}`)
