import fs from 'node:fs';
import { app } from 'electron';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { VARIABLES_FILE } from '../paths';
import { readVariables, updateVariables, writeVariables } from './variables';

const dir = app.getPath('userData');
const onDisk = (): { name: string; value: string }[] => JSON.parse(fs.readFileSync(VARIABLES_FILE, 'utf8'));
const secret = (value: string) => ({ id: 's', name: 'token', value, secret: true });

beforeEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
});
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

describe('secret variables', () => {
  it('survive a round trip at full length, in any alphabet', () => {
    for (const value of ['x'.repeat(2000), 'я'.repeat(2000), '漢'.repeat(2000)]) {
      writeVariables([secret(value)]);
      expect(onDisk()[0].value).toMatch(/^enc:/);
      expect(readVariables()[0].value).toBe(value);
    }
  });

  it('that cannot be decrypted here read as empty but stay in the file', () => {
    const foreign = `enc:${Buffer.from('encrypted by another Windows account').toString('base64')}`;
    fs.writeFileSync(VARIABLES_FILE, JSON.stringify([secret(foreign)]));
    expect(readVariables()[0].value).toBe('');
    updateVariables((list) => [...list, { id: 'o', name: 'other', value: '1', secret: false, computed: null }]);
    expect(onDisk().map((v) => v.value)).toEqual([foreign, '1']);
    updateVariables((list) => list.map((v) => (v.id === 's' ? { ...v, value: 'typed again' } : v)));
    expect(readVariables()[0].value).toBe('typed again');
  });
});
