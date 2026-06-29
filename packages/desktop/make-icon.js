// Generates a 1024x1024 RGBA PNG source icon (no external deps) for `tauri icon`.
const fs = require('fs')
const zlib = require('zlib')
const path = require('path')

const SIZE = 1024
const bg = [0x0f, 0x0b, 0x06, 0xff] // dark warm
const fg = [0xd4, 0xa7, 0x6a, 0xff] // gold

// Rounded square in the center.
const inset = 224
const radius = 160

function inRoundedRect(x, y) {
  const x0 = inset,
    y0 = inset,
    x1 = SIZE - inset,
    y1 = SIZE - inset
  if (x < x0 || x > x1 || y < y0 || y > y1) return false
  // corner rounding
  const cx = Math.min(Math.max(x, x0 + radius), x1 - radius)
  const cy = Math.min(Math.max(y, y0 + radius), y1 - radius)
  const dx = x - cx
  const dy = y - cy
  return dx * dx + dy * dy <= radius * radius
}

// Build raw scanlines (filter byte 0 + RGBA row).
const rowBytes = SIZE * 4 + 1
const raw = Buffer.alloc(rowBytes * SIZE)
for (let y = 0; y < SIZE; y++) {
  raw[y * rowBytes] = 0 // filter: none
  for (let x = 0; x < SIZE; x++) {
    const px = inRoundedRect(x, y) ? fg : bg
    const o = y * rowBytes + 1 + x * 4
    raw[o] = px[0]
    raw[o + 1] = px[1]
    raw[o + 2] = px[2]
    raw[o + 3] = px[3]
  }
}

// CRC32
const crcTable = (() => {
  const t = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    t[n] = c >>> 0
  }
  return t
})()
function crc32(buf) {
  let c = 0xffffffff
  for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

function chunk(type, data) {
  const len = Buffer.alloc(4)
  len.writeUInt32BE(data.length, 0)
  const typeBuf = Buffer.from(type, 'ascii')
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0)
  return Buffer.concat([len, typeBuf, data, crc])
}

const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
const ihdr = Buffer.alloc(13)
ihdr.writeUInt32BE(SIZE, 0)
ihdr.writeUInt32BE(SIZE, 4)
ihdr[8] = 8 // bit depth
ihdr[9] = 6 // color type RGBA
ihdr[10] = 0
ihdr[11] = 0
ihdr[12] = 0
const idat = zlib.deflateSync(raw, { level: 9 })

const png = Buffer.concat([
  sig,
  chunk('IHDR', ihdr),
  chunk('IDAT', idat),
  chunk('IEND', Buffer.alloc(0)),
])

const out = path.join(__dirname, 'app-icon.png')
fs.writeFileSync(out, png)
console.log('wrote', out, png.length, 'bytes')
