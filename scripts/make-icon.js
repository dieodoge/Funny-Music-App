// Draws the app icon (a CD with a play sign in its middle) and writes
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

// Is point (x, y) inside the triangle a, b, c (each [x, y])?
function inTriangle(x, y, a, b, c) {
  const side = (p, q) => (q[0] - p[0]) * (y - p[1]) - (q[1] - p[1]) * (x - p[0]);
  const s = [side(a, b), side(b, c), side(c, a)];
  return s.every((v) => v >= 0) || s.every((v) => v <= 0);
}

// The colours a CD throws back, clockwise from the top.
const SHINE = [[255, 194, 148], [255, 146, 170], [196, 143, 245], [131, 168, 255], [128, 224, 206], [233, 240, 164]];

const discAt = (size) => (x, y) => {
  const r = Math.hypot(x - 0.5, y - 0.5);
  if (r > 0.485) return null;
  // The middle and its play sign are larger in the small sizes, where they would vanish.
  const small = size <= 32;
  const s = small ? 0.12 : 0.1;
  if (inTriangle(x, y, [0.5 - s * 0.68, 0.5 - s], [0.5 + s * 1.16, 0.5], [0.5 - s * 0.68, 0.5 + s])) return [255, 255, 255];
  if (r < (small ? 0.24 : 0.215)) return [27, 23, 48];
  const turn = Math.atan2(x - 0.5, 0.5 - y) / (2 * Math.PI) + 1; // 1 at the top, growing clockwise
  const at = turn * SHINE.length;
  const from = SHINE[Math.floor(at) % SHINE.length];
  const to = SHINE[(Math.floor(at) + 1) % SHINE.length];
  // Two streaks of light, opposite each other, and a rim that shows on a light taskbar.
  const streak = Math.abs((((turn * 2) % 1) + 1) % 1 - 0.27) < 0.055 ? 0.42 : 0;
  const rim = r > 0.468 ? 0.8 : 1;
  return from.map((v, i) => { const c = v + (to[i] - v) * (at % 1); return (c + (255 - c) * streak) * rim; });
};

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
const images = sizes.map((size) => ({ size, data: render(size, discAt(size)) }));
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
