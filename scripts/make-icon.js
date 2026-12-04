// Draws the app icon (a rounded violet tile with four sound bars) and writes
// assets/icon.png and assets/icon.ico, and the taskbar preview's previous / play /
// pause / next icons in assets/thumbar. No dependencies; run: node scripts/make-icon.js
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

function crc32(buf) {
  let c;
  let crc = 0xffffffff;
  for (let n = 0; n < buf.length; n++) {
    c = (crc ^ buf[n]) & 0xff;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crc = (crc >>> 8) ^ c;
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

function png(size, rgba) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    rgba.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  }
  const head = Buffer.alloc(13);
  head.writeUInt32BE(size, 0);
  head.writeUInt32BE(size, 4);
  head[8] = 8;
  head[9] = 6;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', head),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// Is point (x, y) inside a rounded rectangle? All values in 0..1 units.
function inRoundRect(x, y, x0, y0, x1, y1, r) {
  if (x < x0 || x > x1 || y < y0 || y > y1) return false;
  const cx = Math.min(Math.max(x, x0 + r), x1 - r);
  const cy = Math.min(Math.max(y, y0 + r), y1 - r);
  return (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
}

function colorAt(x, y) {
  if (!inRoundRect(x, y, 0.04, 0.04, 0.96, 0.96, 0.22)) return null;
  const bars = [
    [0.235, 0.5, 0.335, 0.74],
    [0.378, 0.38, 0.478, 0.74],
    [0.522, 0.26, 0.622, 0.74],
    [0.665, 0.44, 0.765, 0.74],
  ];
  for (const [x0, y0, x1, y1] of bars) {
    if (inRoundRect(x, y, x0, y0, x1, y1, 0.05)) return [16, 14, 28];
  }
  const t = (x + y) / 2; // diagonal gradient
  return [Math.round(160 - 50 * t), Math.round(140 - 40 * t), Math.round(255 - 20 * t)];
}

// Is point (x, y) inside the triangle a, b, c (each [x, y])?
function inTriangle(x, y, a, b, c) {
  const side = (p, q) => (q[0] - p[0]) * (y - p[1]) - (q[1] - p[1]) * (x - p[0]);
  const s = [side(a, b), side(b, c), side(c, a)];
  return s.every((v) => v >= 0) || s.every((v) => v <= 0);
}

function render(size, colorAt) {
  const ss = 4;
  const out = Buffer.alloc(size * size * 4);
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      for (let sy = 0; sy < ss; sy++) {
        for (let sx = 0; sx < ss; sx++) {
          const c = colorAt((px + (sx + 0.5) / ss) / size, (py + (sy + 0.5) / ss) / size);
          if (c) {
            r += c[0];
            g += c[1];
            b += c[2];
            a++;
          }
        }
      }
      const i = (py * size + px) * 4;
      if (a) {
        out[i] = Math.round(r / a);
        out[i + 1] = Math.round(g / a);
        out[i + 2] = Math.round(b / a);
        out[i + 3] = Math.round((a / (ss * ss)) * 255);
      }
    }
  }
  return png(size, out);
}

function ico(images) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(images.length, 4);
  let offset = 6 + 16 * images.length;
  const entries = images.map(({ size, data }) => {
    const e = Buffer.alloc(16);
    e[0] = size >= 256 ? 0 : size;
    e[1] = size >= 256 ? 0 : size;
    e.writeUInt16LE(1, 4);
    e.writeUInt16LE(32, 6);
    e.writeUInt32LE(data.length, 8);
    e.writeUInt32LE(offset, 12);
    offset += data.length;
    return e;
  });
  return Buffer.concat([header, ...entries, ...images.map((i) => i.data)]);
}

const dir = path.join(__dirname, '..', 'assets');
fs.mkdirSync(dir, { recursive: true });
const sizes = [256, 64, 48, 32, 24, 16];
const images = sizes.map((size) => ({ size, data: render(size, colorAt) }));
fs.writeFileSync(path.join(dir, 'icon.png'), images[0].data);
fs.writeFileSync(path.join(dir, 'icon.ico'), ico(images));
console.log('wrote assets/icon.png and assets/icon.ico');

// Taskbar preview buttons, 16 px (and @2x for high-DPI screens), white for a dark
// taskbar and black for a light one.
const next = (x, y) => inTriangle(x, y, [0.16, 0.18], [0.66, 0.5], [0.16, 0.82]) || inRoundRect(x, y, 0.7, 0.18, 0.84, 0.82, 0.05);
const shapes = {
  play: (x, y) => inTriangle(x, y, [0.26, 0.15], [0.84, 0.5], [0.26, 0.85]),
  pause: (x, y) => inRoundRect(x, y, 0.22, 0.16, 0.42, 0.84, 0.06) || inRoundRect(x, y, 0.58, 0.16, 0.78, 0.84, 0.06),
  next,
  previous: (x, y) => next(1 - x, y),
};
const thumbar = path.join(dir, 'thumbar');
fs.mkdirSync(thumbar, { recursive: true });
for (const [name, shape] of Object.entries(shapes)) {
  for (const [colour, rgb] of Object.entries({ white: [255, 255, 255], black: [28, 28, 28] })) {
    for (const [suffix, size] of [['', 16], ['@2x', 32]]) {
      const file = path.join(thumbar, `${name}-${colour}${suffix}.png`);
      fs.writeFileSync(file, render(size, (x, y) => (shape(x, y) ? rgb : null)));
    }
  }
}
console.log('wrote assets/thumbar/*.png');
