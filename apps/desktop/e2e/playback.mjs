// What the app plays, measured in its own window with generated films:
//   sh e2e/media.sh /tmp/films && node e2e/playback.mjs /tmp/films
// `says` is what the page is told, which is what ZonTV's server goes by; the rest is what happened.
import { readdirSync } from 'node:fs'
import { join } from 'node:path'
import { App, shot, sleep, until } from './app.mjs'
import { serve } from './server.mjs'

const media = process.argv[2]
const shots = process.env.SHOTS
const server = await serve(media)
const app = await new App().start()
await app.cover.run(`app.find(${JSON.stringify(server.url)})`)
await until('the page', async () => (await app.at()) === 'gone')
await app.open()

const TYPES = {
  h264: 'video/mp4; codecs="avc1.640029"',
  hevc: 'video/mp4; codecs="hvc1.1.6.L120.90"',
  'hevc-hdr10': 'video/mp4; codecs="hvc1.2.4.L150.B0"',
  av1: 'video/mp4; codecs="av01.0.08M.08"',
  'av1-hdr10': 'video/mp4; codecs="av01.0.08M.10"',
  vp9: 'video/webm; codecs="vp9"',
  aac: 'audio/mp4; codecs="mp4a.40.2"',
  aac51: 'audio/mp4; codecs="mp4a.40.2"',
  ac3: 'audio/mp4; codecs="ac-3"',
  eac3: 'audio/mp4; codecs="ec-3"',
  flac: 'audio/mp4; codecs="flac"',
  opus: 'audio/webm; codecs="opus"',
}
/** Runs in the page: five seconds from the start, then a jump to 0:14. */
async function play(name, types) {
  const wait = (ms) => new Promise((done) => setTimeout(done, ms))
  const video = document.createElement('video')
  document.querySelector('main').replaceChildren(video)
  const says = types.map((t) => MediaSource.isTypeSupported(t)).every(Boolean) && types.every((t) => video.canPlayType(t))
  let trouble = ''
  let first
  const from = performance.now()
  video.onplaying = () => (first ??= Math.round(performance.now() - from))
  video.onerror = () => (trouble ||= video.error.message || `error ${video.error.code}`)
  let hls
  if (name.startsWith('hls-')) {
    hls = new Hls()
    hls.on(Hls.Events.ERROR, (_, { fatal, details }) => fatal && (trouble ||= details))
    hls.loadSource(`/media/${name}/index.m3u8`)
    hls.attachMedia(video)
  } else video.src = `/media/${name}`
  video.play().catch((e) => (trouble ||= e.name))
  await wait(5000)
  const { totalVideoFrames, droppedVideoFrames } = video.getVideoPlaybackQuality()
  const at = video.currentTime
  const sound = video.webkitAudioDecodedByteCount
  video.currentTime = 14
  await wait(1200)
  const jumped = video.currentTime
  const picture = video.videoWidth > 0 && totalVideoFrames > 0
  hls?.destroy()
  return { says: says ? 'yes' : 'no', picture: picture ? 'yes' : 'no', sound: sound > 0 ? 'yes' : 'no', 'first frame, ms': first, 'after 5 s': +at.toFixed(1), frames: totalVideoFrames, dropped: droppedVideoFrames, 'after a jump to 14': +jumped.toFixed(1), trouble }
}

// Which decoder took the picture, as Chromium's own media panel has it.
let decoder
app.web.onEvent = (event, { properties } = {}) => {
  if (event === 'Media.playerPropertiesChanged') decoder = properties.find((p) => p.name === 'kVideoDecoderName')?.value ?? decoder
}
await app.web.send('Media.enable')

const table = {}
for (const name of readdirSync(media).sort()) {
  const codecs = name.replace(/^hls-|\.\w+$/g, '').split(/-(?=[^-]+$)/)
  decoder = undefined
  const { trouble, ...told } = await app.web.run(`(${play})(${JSON.stringify(name)}, ${JSON.stringify(codecs.map((c) => TYPES[c]))})`)
  table[name] = { ...told, decoder, trouble }
  if (shots) shot(join(shots, `play-${name.replace(/\W/g, '-')}.png`))
}
console.log(await app.web.run('navigator.userAgent'))
console.table(table)
await sleep(100)
await app.stop()
process.exit()
