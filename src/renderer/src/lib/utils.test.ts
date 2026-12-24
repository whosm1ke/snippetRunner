import { describe, expect, it } from 'vitest';
import type { Snippet } from '@shared/types';
import { collectPlaceholders, extractPlaceholders, hasAllValues, resolveSnippet, snippetPlaceholders, substituteAll, trimOutput } from './utils';

const snip = (o: Partial<Snippet>): Snippet => ({ id: 's', name: 's', tag: 't', command: '', steps: null, env: null, cwd: null, stdin: null, ...o }) as Snippet;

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
  it('finds and fills them in env, working directory and stdin too', () => {
    const s = snip({ command: 'npm run {{script}}', env: [{ key: 'BUILD_TARGET', value: '{{target}}' }], cwd: 'C:\\{{project}}', stdin: '{{answer}}\n' });
    expect(snippetPlaceholders(s)).toEqual(['script', 'target', 'project', 'answer']);
    expect(collectPlaceholders([s])).toEqual(['script', 'target', 'project', 'answer']);
    expect(resolveSnippet(s, { script: 'build', target: 'prod', project: 'app', answer: 'y' })).toMatchObject({
      command: 'npm run build', env: [{ key: 'BUILD_TARGET', value: 'prod' }], cwd: 'C:\\app', stdin: 'y\n',
    });
  });
  it('counts an empty value as given', () => {
    const s = snip({ command: 'echo {{a}}' });
    expect(hasAllValues(s, { a: '' })).toBe(true);
    expect(hasAllValues(s, {})).toBe(false);
    expect(hasAllValues(s, null)).toBe(false);
    expect(hasAllValues(snip({ command: 'echo' }), null)).toBe(true);
  });
});

describe('trimOutput', () => {
  it('drops blank lines around the output but keeps the first line aligned', () => {
    expect(trimOutput('\r\n\r\n   N Name\r\n   - ----\r\n1000 a\r\n\r\n')).toBe('   N Name\r\n   - ----\r\n1000 a');
  });
});
