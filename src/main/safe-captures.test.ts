import { describe, expect, it, vi } from 'vitest';
import { extractCapturesSafely } from './safe-captures';

describe('extractCapturesSafely', () => {
  it('takes group 1, or the whole match without a group, and skips invalid patterns', () => {
    const text = 'id: abc\nport 8080';
    expect(
      extractCapturesSafely([{ variable: 'id', pattern: 'id: (\\w+)' }, { variable: 'port', pattern: '\\d+' }, { variable: 'bad', pattern: '(' }, { variable: 'none', pattern: 'zzz' }], text)
    ).toEqual([{ name: 'id', value: 'abc' }, { name: 'port', value: '8080' }]);
  });

  it('stops a runaway pattern in time and keeps what was captured before it', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const started = Date.now();
    const result = extractCapturesSafely([{ variable: 'ok', pattern: 'a' }, { variable: 'stuck', pattern: '^(a+)+$' }], `${'a'.repeat(40)}!`, 300);
    expect(Date.now() - started).toBeLessThan(2000);
    expect(result).toEqual([{ name: 'ok', value: 'a' }]);
  });
});
