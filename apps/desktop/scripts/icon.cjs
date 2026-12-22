// Draws the app's icon from ZonTV's mark (apps/web/public/favicon.svg) into icons/, in every size
// Windows and Linux ask for:   pnpm exec electron scripts/icon.cjs
// The plate is apps/macos's (scripts/icon.swift), without the margin macOS wants around it.
const { app, BrowserWindow } = require('electron')
const { mkdirSync, readFileSync, writeFileSync } = require('node:fs')
const { join } = require('node:path')

const SIZES = [16, 24, 32, 48, 64, 128, 256, 512, 1024]
const out = join(__dirname, '../icons')
const mark = readFileSync(join(__dirname, '../../web/public/favicon.svg'), 'utf8')
  .replace(/<style>[\s\S]*?<\/style>/, '<style>.m { fill: #f6f6f4 }</style>')
  .replace('<svg ', '<svg width="1024" height="1024" ')

/** Runs in the page: one size as PNG and as plain pixels. */
async function draw(size, svg) {
  const image = new Image()
  image.src = `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`
  await image.decode()
  const canvas = Object.assign(document.createElement('canvas'), { width: size, height: size })
  const c = canvas.getContext('2d')
  c.scale(size / 1024, size / 1024)
  const gray = (w, a = 1) => `rgb(${w * 255} ${w * 255} ${w * 253} / ${a})`
  c.beginPath()
  c.roundRect(24, 24, 976, 976, 219)
  const ground = c.createLinearGradient(0, 24, 0, 1000)
  ground.addColorStop(0, gray(0.15))
  ground.addColorStop(0.85, gray(0.015))
  c.fillStyle = ground
  c.fill()
  // An edge of light, or the plate is lost on a dark desktop.
  c.clip()
  c.strokeStyle = gray(1, 0.14)
  c.lineWidth = Math.max(10, 1024 / size)
  c.stroke()
  // Small, the mark takes more of the plate, or its bands run together.
  const width = size <= 32 ? 760 : 600
  c.drawImage(image, 512 - width / 2, 512 - width / 2, width, width)
  return { png: canvas.toDataURL('image/png').split(',')[1], pixels: [...c.getImageData(0, 0, size, size).data] }
}

/** A picture in an .ico: Windows' own bitmap, upside down and BGRA, with an empty mask after it. */
function bitmap(size, pixels) {
  const head = Buffer.alloc(40)
  head.writeUInt32LE(40, 0)
  head.writeInt32LE(size, 4)
  head.writeInt32LE(size * 2, 8)
  head.writeUInt16LE(1, 12)
  head.writeUInt16LE(32, 14)
  const body = Buffer.alloc(size * size * 4)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const from = (y * size + x) * 4
      const [r, g, b, a] = pixels.slice(from, from + 4)
      body.set([b, g, r, a], ((size - 1 - y) * size + x) * 4)
    }
  }
  return Buffer.concat([head, body, Buffer.alloc(Math.ceil(size / 32) * 4 * size)])
}

app.whenReady().then(async () => {
  const window = new BrowserWindow({ show: false })
  await window.loadURL('about:blank')
  mkdirSync(out, { recursive: true })
  const ico = []
  for (const size of SIZES) {
    const { png, pixels } = await window.webContents.executeJavaScript(`(${draw})(${size}, ${JSON.stringify(mark)})`)
    const file = Buffer.from(png, 'base64')
    writeFileSync(join(out, `${size}x${size}.png`), file)
    if (size <= 256) ico.push({ size, data: size === 256 ? file : bitmap(size, pixels) })
  }
  const head = Buffer.alloc(6 + 16 * ico.length)
  head.writeUInt16LE(1, 2)
  head.writeUInt16LE(ico.length, 4)
  let at = head.length
  ico.forEach(({ size, data }, i) => {
    const entry = 6 + 16 * i
    head.set([size % 256, size % 256, 0, 0, 1, 0, 32, 0], entry)
    head.writeUInt32LE(data.length, entry + 8)
    head.writeUInt32LE(at, entry + 12)
    at += data.length
  })
  writeFileSync(join(out, 'icon.ico'), Buffer.concat([head, ...ico.map((i) => i.data)]))
  app.quit()
})
