// Draws the opening picture: a dark room, seen from where the television stands, with ZonTV's
// crescent on the wall as the lamp and the screen's own light falling in from this side.
// A small path tracer, so the light is real light; nothing here is anyone's photograph.
//   nice -n 19 node scripts/room.mjs <out.ppm> [width] [samples] [workers]
// The picture on the site: width 1440, 110 samples, then a small median filter against the last specks,
// scaled to 2880, and the mark itself laid over its own place once more, sharp (left 1716.6, top 143,
// 453.9 wide, #fffaf0).
import { writeFileSync } from 'node:fs'
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads'

const [out = 'room.ppm', W = '960', SPP = '200', JOBS = '2'] = isMainThread ? process.argv.slice(2) : []
const cfg = isMainThread ? { w: +W, h: Math.round((+W * 9) / 16), spp: +SPP } : workerData

// ---- the room ----------------------------------------------------------------------------------
// x right, y up, z away from the screen. The wall stands at z = 5.
const WALL = 5
const box = (x, y, z, hx, hy, hz, r, mat) => ({ x, y, z, hx, hy, hz, r, mat })
const FABRIC = [0.36, 0.3, 0.27]
const CUSHION = [0.52, 0.3, 0.2]
const OAK = [0.4, 0.25, 0.14]
const things = [
  // The sofa: base, back, arms, two seats, two back cushions, one loose cushion.
  box(1.15, 0.24, 4.05, 1.42, 0.14, 0.5, 0.05, FABRIC),
  box(1.15, 0.58, 4.52, 1.42, 0.42, 0.13, 0.09, FABRIC),
  box(-0.17, 0.42, 4.05, 0.13, 0.3, 0.52, 0.09, FABRIC),
  box(2.47, 0.42, 4.05, 0.13, 0.3, 0.52, 0.09, FABRIC),
  box(0.55, 0.46, 3.98, 0.575, 0.1, 0.5, 0.07, FABRIC),
  box(1.75, 0.46, 3.98, 0.575, 0.1, 0.5, 0.07, FABRIC),
  box(0.55, 0.8, 4.33, 0.55, 0.26, 0.11, 0.09, FABRIC),
  box(1.75, 0.8, 4.33, 0.55, 0.26, 0.11, 0.09, FABRIC),
  box(2.06, 0.74, 4.12, 0.2, 0.2, 0.07, 0.065, CUSHION),
  // A blanket over the arm.
  box(-0.17, 0.565, 3.95, 0.155, 0.17, 0.2, 0.05, CUSHION),
  // A low table with a bowl on it.
  box(1.05, 0.33, 2.75, 0.62, 0.025, 0.3, 0.02, OAK),
  box(0.55, 0.15, 2.75, 0.03, 0.16, 0.22, 0.01, OAK),
  box(1.55, 0.15, 2.75, 0.03, 0.16, 0.22, 0.01, OAK),
  // A side table.
  box(3.0, 0.5, 4.3, 0.22, 0.02, 0.22, 0.015, OAK),
  box(3.0, 0.25, 4.3, 0.025, 0.25, 0.025, 0.01, OAK),
  // Books on it.
  box(2.98, 0.545, 4.28, 0.13, 0.02, 0.09, 0.006, [0.5, 0.46, 0.4]),
  box(3.0, 0.58, 4.29, 0.11, 0.014, 0.085, 0.006, [0.2, 0.27, 0.32]),
]
const FLOOR = [0.2, 0.13, 0.085]
const PLASTER = [0.42, 0.4, 0.38]
const RUG = [0.3, 0.27, 0.24]

/** The crescent of the mark (the 32-unit canvas of favicon.svg), on the wall: centre and size in metres. */
const MOON = { x: 1.2, y: 1.98, r: 0.52 }
const BANDS = [[-99, 9.9, 0.7], [11.1, 14.9, -0.9], [16.1, 19.9, 0.9], [21.1, 99, -0.3]]
function inMoon(x, y) {
  const k = 12 / MOON.r
  const v = 16 - (y - MOON.y) * k
  let u = 16 + (x - MOON.x) * k
  const band = BANDS.find(([a, b]) => v >= a && v <= b)
  if (!band) return false
  u -= band[2]
  // The outer disc less the inner one, which touches it at the upper left (as the mark's path has it).
  if ((u - 16) ** 2 + (v - 16) ** 2 > 144) return false
  return (u - 15.32) ** 2 + (v - 13.29) ** 2 > 9.312 ** 2
}
const MOONLIGHT = [15, 11.6, 7.8]
/** How it looks itself: a warm white that keeps its colour, dimmer than the light it gives. */
const MOONFACE = [2.6, 2.05, 1.45]
/** The screen, behind the camera: cool, wide and weak. */
const SCREEN = { x: 0.2, y: 1.1, z: -0.4, hx: 0.95, hy: 0.55, c: [1.5, 2.1, 3.0] }

function sd(b, x, y, z) {
  const qx = Math.abs(x - b.x) - b.hx + b.r
  const qy = Math.abs(y - b.y) - b.hy + b.r
  const qz = Math.abs(z - b.z) - b.hz + b.r
  const ox = qx > 0 ? qx : 0, oy = qy > 0 ? qy : 0, oz = qz > 0 ? qz : 0
  return Math.sqrt(ox * ox + oy * oy + oz * oz) + Math.min(Math.max(qx, qy, qz), 0) - b.r
}
/** The box a ray could meet, as slabs: most rays miss most things. */
function slab(b, o, d) {
  let a = 0, z = 1e9
  const c = [b.x, b.y, b.z], h = [b.hx, b.hy, b.hz]
  for (let i = 0; i < 3; i++) {
    const inv = 1 / d[i]
    let t0 = (c[i] - h[i] - o[i]) * inv, t1 = (c[i] + h[i] - o[i]) * inv
    if (t0 > t1) [t0, t1] = [t1, t0]
    if (t0 > a) a = t0
    if (t1 < z) z = t1
    if (a > z) return -1
  }
  return a
}
function hit(o, d, far) {
  let best = far, who = null
  for (const b of things) {
    let t = slab(b, o, d)
    if (t < 0 || t >= best) continue
    for (let i = 0; i < 48; i++) {
      const s = sd(b, o[0] + d[0] * t, o[1] + d[1] * t, o[2] + d[2] * t)
      if (s < 0.0006) { if (t < best) { best = t; who = b } break }
      t += s
      if (t >= best || s > 6) break
    }
  }
  return who ? { t: best, b: who } : null
}
function trace(o, d) {
  let t = 1e9, n = null, c = null, kind = 0
  if (d[1] < 0) { const s = -o[1] / d[1]; if (s < t) { t = s; n = [0, 1, 0]; kind = 1 } }
  if (d[2] > 0) { const s = (WALL - o[2]) / d[2]; if (s < t) { t = s; n = [0, 0, -1]; kind = 2 } }
  if (d[1] > 0) { const s = (3 - o[1]) / d[1]; if (s < t) { t = s; n = [0, -1, 0]; kind = 3 } }
  const h = hit(o, d, t)
  if (h) {
    const e = 0.0008, x = o[0] + d[0] * h.t, y = o[1] + d[1] * h.t, z = o[2] + d[2] * h.t
    const nx = sd(h.b, x + e, y, z) - sd(h.b, x - e, y, z), ny = sd(h.b, x, y + e, z) - sd(h.b, x, y - e, z), nz = sd(h.b, x, y, z + e) - sd(h.b, x, y, z - e)
    const l = Math.hypot(nx, ny, nz) || 1
    return { t: h.t, n: [nx / l, ny / l, nz / l], c: h.b.mat, kind: 4 }
  }
  if (t > 40) return null
  const x = o[0] + d[0] * t, z = o[2] + d[2] * t, y = o[1] + d[1] * t
  if (kind === 1) {
    if (Math.abs(x - 1.1) < 1.75 && Math.abs(z - 3.1) < 1.05) c = RUG
    else {
      // Floorboards running away from the screen.
      const board = Math.floor(x / 0.16), g = Math.abs(x / 0.16 - board - 0.5)
      const v = 0.8 + 0.4 * Math.abs(Math.sin(board * 12.9898) * 43758.5453 % 1)
      c = g > 0.485 ? [0.03, 0.02, 0.015] : FLOOR.map((k) => k * v)
    }
  } else c = PLASTER
  const glow = kind === 2 && inMoon(x, y)
  return { t, n, c, kind, glow }
}
function cosine(n) {
  const a = 6.2831853 * Math.random(), z = 2 * Math.random() - 1, r = Math.sqrt(1 - z * z)
  const x = n[0] + r * Math.cos(a) * 0.999, y = n[1] + r * Math.sin(a) * 0.999, w = n[2] + z * 0.999
  const l = Math.hypot(x, y, w)
  return [x / l, y / l, w / l]
}
/** Points on the crescent, to send light from directly. */
const moonPoints = []
while (moonPoints.length < 4096) {
  const x = MOON.x + (Math.random() * 2 - 1) * MOON.r * 1.1, y = MOON.y + (Math.random() * 2 - 1) * MOON.r * 1.1
  if (inMoon(x, y)) moonPoints.push([x, y])
}
let tried = 0, inside = 0
for (; tried < 200000; tried++) if (inMoon(MOON.x + (Math.random() * 2 - 1) * MOON.r * 1.1, MOON.y + (Math.random() * 2 - 1) * MOON.r * 1.1)) inside++
const MOON_AREA = (inside / tried) * (2.2 * MOON.r) ** 2

function clear(p, q) {
  const d = [q[0] - p[0], q[1] - p[1], q[2] - p[2]], l = Math.hypot(...d)
  return !hit(p, [d[0] / l, d[1] / l, d[2] / l], l - 0.02)
}
function direct(p, n) {
  const sum = [0, 0, 0]
  // The crescent stands 4 cm off the wall, so it washes over the plaster as a lamp does.
  const m = moonPoints[(Math.random() * moonPoints.length) | 0]
  const q = [m[0], m[1], WALL - 0.07]
  let d = [q[0] - p[0], q[1] - p[1], q[2] - p[2]], l = Math.hypot(...d)
  let cs = (d[0] * n[0] + d[1] * n[1] + d[2] * n[2]) / l
  if (cs > 0) {
    // Forward it shines by the cosine; sideways onto the wall like a soft edge light.
    const front = Math.max(0.16, d[2] > 0 ? d[2] / l : 0.16)
    if (clear(p, q)) { const g = (cs * front * MOON_AREA) / (3.14159 * Math.max(l * l, 0.03)); for (let i = 0; i < 3; i++) sum[i] += MOONLIGHT[i] * g }
  }
  const s = [SCREEN.x + (Math.random() * 2 - 1) * SCREEN.hx, SCREEN.y + (Math.random() * 2 - 1) * SCREEN.hy, SCREEN.z]
  d = [s[0] - p[0], s[1] - p[1], s[2] - p[2]]; l = Math.hypot(...d)
  cs = (d[0] * n[0] + d[1] * n[1] + d[2] * n[2]) / l
  if (cs > 0 && d[2] < 0 && clear(p, s)) { const g = (cs * (-d[2] / l) * 4 * SCREEN.hx * SCREEN.hy) / (3.14159 * l * l); for (let i = 0; i < 3; i++) sum[i] += SCREEN.c[i] * g }
  return sum
}
const EYE = [-0.05, 1.3, -0.5]
const WIDE = 1.3
function radiance(px, py, seen) {
  // Looking a little left of the sofa, so it stands on the right and the words have the dark.
  const u = ((px + Math.random()) / cfg.w - 0.5) * WIDE, v = (0.5 - (py + Math.random()) / cfg.h) * WIDE * (9 / 16)
  let d = [u, v - 0.075, 1]
  let l = Math.hypot(...d); d = d.map((k) => k / l)
  let o = EYE
  const got = [0, 0, 0], left = [1, 1, 1]
  for (let depth = 0; depth < 4; depth++) {
    const h = trace(o, d)
    if (!h) break
    // What the smoothing afterwards must not blur across: which way it faces, how far, its colour.
    if (depth === 0) { seen[0] += h.n[0]; seen[1] += h.n[1]; seen[2] += h.n[2]; seen[3] += h.t; seen[4] += h.glow ? 9 : h.c[0]; seen[5] += h.glow ? 9 : h.c[2] }
    if (h.glow) { if (depth === 0) for (let i = 0; i < 3; i++) got[i] += MOONFACE[i]; break }
    const p = [o[0] + d[0] * h.t + h.n[0] * 0.002, o[1] + d[1] * h.t + h.n[1] * 0.002, o[2] + d[2] * h.t + h.n[2] * 0.002]
    // The boards and the table are waxed: a little of the room shows in them.
    if (depth === 0 && (h.kind === 1 && h.c !== RUG || h.c === OAK)) {
      const c = -(d[0] * h.n[0] + d[1] * h.n[1] + d[2] * h.n[2])
      if (Math.random() < 0.05 + 0.6 * (1 - c) ** 5) {
        const j = 0.06
        d = [d[0] + 2 * c * h.n[0] + (Math.random() - 0.5) * j, d[1] + 2 * c * h.n[1] + (Math.random() - 0.5) * j, d[2] + 2 * c * h.n[2] + (Math.random() - 0.5) * j]
        l = Math.hypot(...d); d = d.map((k) => k / l)
        const r = trace(p, d)
        if (r?.glow) { for (let i = 0; i < 3; i++) got[i] += MOONFACE[i]; break }
        o = p
        continue
      }
    }
    for (let i = 0; i < 3; i++) left[i] *= h.c[i]
    const L = direct(p, h.n)
    for (let i = 0; i < 3; i++) got[i] += left[i] * Math.min(L[i], depth ? 1.2 : 6)
    o = p; d = cosine(h.n)
  }
  return got
}

/** Takes the grain off within one surface (an a-trous pass), never across an edge. */
function smooth(src, marks, step) {
  const { w, h } = cfg, to = new Float64Array(src.length), K = [0.0625, 0.25, 0.375, 0.25, 0.0625]
  const lum = (i) => src[i * 3] * 0.3 + src[i * 3 + 1] * 0.6 + src[i * 3 + 2] * 0.1
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, l = lum(i)
    let r = 0, g = 0, b = 0, all = 0
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
      const X = x + dx * step, Y = y + dy * step
      if (X < 0 || Y < 0 || X >= w || Y >= h) continue
      const j = Y * w + X
      let far = 0
      for (let k = 0; k < 3; k++) far += (marks[i * 6 + k] - marks[j * 6 + k]) ** 2 * 24
      far += (marks[i * 6 + 3] - marks[j * 6 + 3]) ** 2 * 6
      far += ((marks[i * 6 + 4] - marks[j * 6 + 4]) ** 2 + (marks[i * 6 + 5] - marks[j * 6 + 5]) ** 2) * 300
      far += ((l - lum(j)) / (0.35 * l + 0.004)) ** 2
      const k = K[dx + 2] * K[dy + 2] * Math.exp(-far)
      r += src[j * 3] * k; g += src[j * 3 + 1] * k; b += src[j * 3 + 2] * k; all += k
    }
    to[i * 3] = r / all; to[i * 3 + 1] = g / all; to[i * 3 + 2] = b / all
  }
  return to
}

if (isMainThread) {
  let sum = new Float64Array(cfg.w * cfg.h * 3)
  const marks = new Float64Array(cfg.w * cfg.h * 6)
  let row = 0, done = 0
  const jobs = Array.from({ length: +JOBS }, () => new Promise((resolve) => {
    const w = new Worker(new URL(import.meta.url), { workerData: cfg })
    const next = () => (row < cfg.h ? w.postMessage(row++) : (w.terminate(), resolve()))
    w.on('message', ({ y, line, marks: m }) => { sum.set(line, y * cfg.w * 3); marks.set(m, y * cfg.w * 6); if (++done % 60 === 0) console.log(done, '/', cfg.h); next() })
    next()
  }))
  await Promise.all(jobs)
  for (const step of [1, 2, 4, 1]) sum = smooth(sum, marks, step)
  const px = Buffer.alloc(sum.length * 2)
  sum.forEach((v, i) => {
    // Filmic curve, then sRGB; 16 bits, so the dark stays smooth.
    const x = v * 1.35, y = (x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14)
    const s = Math.min(1, Math.max(0, y)), g = s <= 0.0031308 ? s * 12.92 : 1.055 * s ** (1 / 2.4) - 0.055
    px.writeUInt16BE(Math.round(g * 65535), i * 2)
  })
  writeFileSync(out, Buffer.concat([Buffer.from(`P6\n${cfg.w} ${cfg.h}\n65535\n`), px]))
} else {
  parentPort.on('message', (y) => {
    const line = new Float64Array(cfg.w * 3), marks = new Float64Array(cfg.w * 6)
    for (let x = 0; x < cfg.w; x++) {
      const seen = [0, 0, 0, 0, 0, 0]
      for (let s = 0; s < cfg.spp; s++) { const c = radiance(x, y, seen); for (let i = 0; i < 3; i++) line[x * 3 + i] += c[i] / cfg.spp }
      for (let i = 0; i < 6; i++) marks[x * 6 + i] = seen[i] / cfg.spp
    }
    parentPort.postMessage({ y, line, marks })
  })
}
