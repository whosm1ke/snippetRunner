import { describe, expect, it } from 'vitest';
import type { Snippet } from '@shared/types';
import { searchLabelled, searchSnippets } from './search';

const snip = (name: string, command: string, tag = 'misc'): Snippet => ({ id: name, name, tag, command, steps: null, cwd: null, notes: null }) as Snippet;
const LIBRARY = [
  snip('Git status', 'git status', 'git'),
  snip('Listening ports', 'Get-NetTCPConnection', 'network'),
  snip('IP configuration', 'ipconfig /all', 'network'),
  snip('List files', 'ls', 'files'),
  snip('Стан сервера', 'ping server', 'мережа'),
];
const names = (query: string) => searchSnippets(LIBRARY, query).map((s) => s.name);

describe('searchSnippets', () => {
  it('finds one- and two-character queries, best match first', () => {
    expect(names('ip')[0]).toBe('IP configuration');
    expect(names('ls')).toEqual(['List files']);
    expect(names('ме')).toEqual(['Стан сервера']);
    expect(names('g')[0]).toBe('Git status');
  });
  it('still forgives typos in longer queries', () => {
    expect(names('staus')).toContain('Git status');
  });
  it('does not add what is only close when something matches', () => {
    const library = [snip('Battery status', 'Get-CimInstance Win32_Battery | Select-Object EstimatedChargeRemaining', 'utility'), snip('Recent Windows updates', 'Get-HotFix | Sort-Object InstalledOn -Descending', 'utility'), snip('Ping a host', 'Test-Connection {{host}} -Count 4', 'network')];
    expect(searchSnippets(library, 'ping').map((s) => s.name)).toEqual(['Ping a host']);
    expect(searchSnippets(library, 'batery').map((s) => s.name)).toContain('Battery status');
  });
  it('finds all the words, in any order, and the exact phrase first', () => {
    const library = [snip('Status of git', 'git status'), snip('Git log', 'git log'), snip('Git status', 'git status')];
    expect(searchSnippets(library, 'status git').map((s) => s.name)).toEqual(['Status of git', 'Git status']);
    expect(searchSnippets(library, 'git status')[0].name).toBe('Git status');
  });
  it('returns nothing when nothing matches, rather than guess from three characters', () => {
    expect(names('zz')).toEqual([]);
    expect(names('fls')).toEqual([]);
  });
});

describe('searchLabelled', () => {
  const items = [
    { label: 'New snippet', keywords: 'add create' },
    { label: 'Git status', keywords: 'git git status' },
  ];
  it('narrows the list from the first character', () => {
    expect(searchLabelled(items, 'g').map((i) => i.label)).toEqual(['Git status']);
  });
  it('shows everything for an empty query', () => {
    expect(searchLabelled(items, '')).toHaveLength(2);
  });
});
