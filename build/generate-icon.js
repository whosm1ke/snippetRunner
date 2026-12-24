// build/generate-icon.js — generates build/icon.ico (gitignored, a build
// artifact regenerated on every packaging run) at multiple standard Windows
// icon sizes, for electron-builder's `build.win.icon`/`build.icon` config —
// the .exe's own file icon, the taskbar icon, and the NSIS installer icon
// all come from this, and none of them can use a NativeImage the way
// src/main/icon.ts's tray/window icon can; electron-builder needs a real
// .ico file on disk at pack time. Kept as a plain Node script (not
// TypeScript — same reasoning as build/afterPack.js: electron-builder loads
// build hooks directly, outside the Vite/tsc pipeline) that draws the same
// mark src/main/icon.ts draws at runtime, so the packaged .exe's icon matches
// the tray/window icon instead of falling back to Electron's own default — see the `beforePack` wiring in package.json.
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

function crc32(buf) {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc ^= buf[i];
    for (let k = 0; k < 8; k++) {
      crc = crc & 1 ? (crc >>> 1) ^ 0xedb88320 : crc >>> 1;
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crc]);
}

// The app's mark on a 32x32 grid: a rounded square, the rail with one stop on
// it, and the row beside that stop. Drawn by measuring distances, so it is
// sharp at any size. Keep in step with src/main/icon.ts:
// icon.test.ts compares the two.
const ACCENT = [61, 139, 217];
const DARK = [27, 27, 26];
const LIGHT = [242, 241, 238];
const SAMPLES = 4; // per side of a pixel

function inSquare(x, y) {
  const dx = Math.max(Math.abs(x - 16) - 7, 0);
  const dy = Math.max(Math.abs(y - 16) - 7, 0);
  return Math.hypot(dx, dy) <= 8;
}

function markColor(x, y, ground, ink) {
  if (!inSquare(x, y)) return null;
  const stop = Math.hypot(x - 10.5, y - 16);
  if (stop < 3) return ground;
  const rail = Math.hypot(x - 10.5, y - Math.min(Math.max(y, 5), 27));
  if (stop <= 6 || rail <= 1.5) return ACCENT;
  const row = Math.hypot(x - Math.min(Math.max(x, 19), 26), y - 16);
  return row <= 1.5 ? ink : ground;
}

function buildIconPng(size, onDark = false) {
  const [ground, ink] = onDark ? [LIGHT, DARK] : [DARK, LIGHT];
  const raw = Buffer.alloc((size * 4 + 1) * size); // each scanline starts with its filter type, 0 = none
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const sum = [0, 0, 0];
      let hits = 0;
      for (let i = 0; i < SAMPLES * SAMPLES; i++) {
        const sx = x + ((i % SAMPLES) + 0.5) / SAMPLES;
        const sy = y + (Math.floor(i / SAMPLES) + 0.5) / SAMPLES;
        const color = markColor((sx * 32) / size, (sy * 32) / size, ground, ink);
        if (!color) continue;
        hits++;
        color.forEach((c, k) => { sum[k] += c; });
      }
      if (!hits) continue;
      const at = y * (size * 4 + 1) + 1 + x * 4;
      sum.forEach((c, k) => { raw[at + k] = Math.round(c / hits); });
      raw[at + 3] = Math.round((hits / (SAMPLES * SAMPLES)) * 255);
    }
  }

  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // color type: RGBA
  const idat = zlib.deflateSync(raw);
  return Buffer.concat([signature, pngChunk('IHDR', ihdr), pngChunk('IDAT', idat), pngChunk('IEND', Buffer.alloc(0))]);
}

// Windows .ico container: a 6-byte ICONDIR header, one 16-byte
// ICONDIRENTRY per image, then each image's raw file bytes concatenated.
// Embedding full PNG files directly (rather than legacy BMP/DIB data) is
// valid for ICO since Windows Vista and is what every modern icon tool
// does — far simpler than hand-rolling BMP encoding too.
function buildIco(sizes) {
  const images = sizes.map((size) => ({ size, png: buildIconPng(size) }));
  const dir = Buffer.alloc(6);
  dir.writeUInt16LE(0, 0); // reserved
  dir.writeUInt16LE(1, 2); // type: icon
  dir.writeUInt16LE(images.length, 4);

  let offset = 6 + images.length * 16;
  const entries = [];
  for (const { size, png } of images) {
    const entry = Buffer.alloc(16);
    entry[0] = size >= 256 ? 0 : size; // 0 means 256 per the ICO spec
    entry[1] = size >= 256 ? 0 : size;
    entry[2] = 0; // color palette
    entry[3] = 0; // reserved
    entry.writeUInt16LE(1, 4); // color planes
    entry.writeUInt16LE(32, 6); // bits per pixel
    entry.writeUInt32LE(png.length, 8);
    entry.writeUInt32LE(offset, 12);
    entries.push(entry);
    offset += png.length;
  }

  return Buffer.concat([dir, ...entries, ...images.map((i) => i.png)]);
}

function generate() {
  const outPath = path.join(__dirname, 'icon.ico');
  const ico = buildIco([16, 20, 24, 32, 48, 64, 256]);
  fs.writeFileSync(outPath, ico);
  console.log(`generate-icon: wrote ${outPath} (${ico.length} bytes)`);
  return outPath;
}

module.exports = { generate, buildIconPng, buildIco };

// Support `node build/generate-icon.js` directly (manual regeneration/
// verification) in addition to being required as electron-builder's
// beforePack hook (see package.json's `build.beforePack`).
if (require.main === module) {
  generate();
}
