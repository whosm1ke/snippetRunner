// The icon is drawn twice: here while the app runs, and by a plain Node
// script for the .exe file. Both must be the same picture.
import { createRequire } from 'node:module';
import path from 'node:path';
import zlib from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { buildIconPng } from './icon';

const forExe = createRequire(import.meta.url)(path.join(process.cwd(), 'build/generate-icon.js')) as { buildIconPng(size: number, onDark?: boolean): Buffer };

describe('the app icon', () => {
  it.each([16, 20, 32, 48])('is the same in the tray and on the .exe at %i px', (size) => {
    expect(buildIconPng(size).equals(forExe.buildIconPng(size))).toBe(true);
    expect(buildIconPng(size, true).equals(forExe.buildIconPng(size, true))).toBe(true);
  });

  it('has clear corners and a solid middle', () => {
    const size = 32;
    const png = buildIconPng(size);
    const at = png.indexOf('IDAT');
    const raw = zlib.inflateSync(png.subarray(at + 4, at + 4 + png.readUInt32BE(at - 4)));
    const pixel = (x: number, y: number) => [...raw.subarray(y * (size * 4 + 1) + 1 + x * 4, y * (size * 4 + 1) + 5 + x * 4)];
    expect(pixel(0, 0)[3]).toBe(0);
    expect(pixel(10, 8)).toEqual([61, 139, 217, 255]); // the rail
    expect(pixel(22, 16)).toEqual([242, 241, 238, 255]); // the row beside it
    expect(pixel(22, 24)).toEqual([27, 27, 26, 255]);
  });
});
