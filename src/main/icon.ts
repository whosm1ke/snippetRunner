// icon.ts — draws the tray and window icon at runtime (own small PNG encoder:
// raw RGBA scanlines + zlib + chunks), so the app ships no image files.
import zlib from 'node:zlib';
import { nativeImage, nativeTheme, type NativeImage } from 'electron';

function crc32(buf: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc ^= buf[i];
    for (let k = 0; k < 8; k++) {
      crc = crc & 1 ? (crc >>> 1) ^ 0xedb88320 : crc >>> 1;
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crc]);
}

// The app's mark on a 32x32 grid: a rounded square, the rail with one stop on
// it, and the row beside that stop. Drawn by measuring distances, so it is
// sharp at any size. Keep in step with build/generate-icon.js:
// icon.test.ts compares the two.
const ACCENT = [61, 139, 217];
const DARK = [27, 27, 26];
const LIGHT = [242, 241, 238];
const SAMPLES = 4; // per side of a pixel

function inSquare(x: number, y: number): boolean {
  const dx = Math.max(Math.abs(x - 16) - 7, 0);
  const dy = Math.max(Math.abs(y - 16) - 7, 0);
  return Math.hypot(dx, dy) <= 8;
}

function markColor(x: number, y: number, ground: number[], ink: number[]): number[] | null {
  if (!inSquare(x, y)) return null;
  const stop = Math.hypot(x - 10.5, y - 16);
  if (stop < 3) return ground;
  const rail = Math.hypot(x - 10.5, y - Math.min(Math.max(y, 5), 27));
  if (stop <= 6 || rail <= 1.5) return ACCENT;
  const row = Math.hypot(x - Math.min(Math.max(x, 19), 26), y - 16);
  return row <= 1.5 ? ink : ground;
}

/** The mark as a PNG: dark with light ink, or the other way round for a dark taskbar. */
export function buildIconPng(size = 32, onDark = false): Buffer {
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
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const idat = zlib.deflateSync(raw);

  return Buffer.concat([signature, pngChunk('IHDR', ihdr), pngChunk('IDAT', idat), pngChunk('IEND', Buffer.alloc(0))]);
}

/** For the tray and the window. Windows picks the closest size, so a taskbar at 100, 125, 150 or 200 % each gets a drawing of its own instead of a stretched one. */
export function buildAppIcon(): NativeImage {
  try {
    const onDark = nativeTheme.shouldUseDarkColorsForSystemIntegratedUI;
    const icon = nativeImage.createEmpty();
    for (const scaleFactor of [1, 1.25, 1.5, 2, 3]) {
      icon.addRepresentation({ scaleFactor, buffer: buildIconPng(16 * scaleFactor, onDark) });
    }
    return icon;
  } catch (err) {
    console.error('Failed to build app icon, falling back to empty image:', err);
    return nativeImage.createEmpty();
  }
}
