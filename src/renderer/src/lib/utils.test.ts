import { describe, expect, it } from 'vitest';
import { extractPlaceholders, substituteAll, trimOutput } from './utils';

describe('placeholders', () => {
  it('accepts names in any alphabet, and hyphens', () => {
    expect(extractPlaceholders('ping {{хост}} {{ my-host }} {{host_1}}')).toEqual(['хост', 'my-host', 'host_1']);
    expect(substituteAll('ping {{хост}}', { хост: 'a.b' })).toBe('ping a.b');
  });
  it('leaves docker/Go format strings alone', () => {
    expect(extractPlaceholders("docker ps --format '{{.Names}} {{json .}} {{- end -}}'")).toEqual([]);
  });
  it('inserts values literally, whatever they contain', () => {
    expect(substituteAll('a {{x}} b {{x}}', { x: "$& $1 $' {{y}}" })).toBe("a $& $1 $' {{y}} b $& $1 $' {{y}}");
  });
  it('leaves names without a value in place', () => {
    expect(substituteAll('robocopy {{src}} {{dst}}', { src: 'a' })).toBe('robocopy a {{dst}}');
  });
});

describe('trimOutput', () => {
  it('drops blank lines around the output but keeps the first line aligned', () => {
    expect(trimOutput('\r\n\r\n   N Name\r\n   - ----\r\n1000 a\r\n\r\n')).toBe('   N Name\r\n   - ----\r\n1000 a');
  });
});
