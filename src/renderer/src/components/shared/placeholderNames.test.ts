import { describe, it, expect } from 'vitest';
import { snippetPlaceholders } from '@shared/placeholders';
import { isUsableName, unusablePlaceholders } from './placeholderNames';

describe('unusablePlaceholders', () => {
  it('finds names that look like placeholders but are sent to the shell as typed', () => {
    expect(unusablePlaceholders('ping {{my server}} {{ api key }} {{host}} {{my server}}')).toEqual(['my server', 'api key']);
  });

  it('leaves other uses of double braces alone', () => {
    expect(unusablePlaceholders('docker ps --format "{{.Names}} {{json .}}" {{ok_1}} {{}} {{$x}}')).toEqual([]);
  });

  it('agrees with isUsableName', () => {
    expect(['host', 'HOST_2', '9'].every(isUsableName)).toBe(true);
    expect(['my server', '.Names', ''].some(isUsableName)).toBe(false);
  });
});

describe('snippetPlaceholders', () => {
  it('looks everywhere a run fills them in', () => {
    const rest = { env: [{ key: 'T', value: '{{target}}' }], cwd: 'C:\\{{dir}}', stdin: '{{answer}}' };
    expect(snippetPlaceholders({ command: 'x {{a}}', steps: null, ...rest })).toEqual(['a', 'target', 'dir', 'answer']);
    expect(snippetPlaceholders({ command: 'old {{a}}', steps: ['s {{b}}'], env: null, cwd: null, stdin: null })).toEqual(['b']);
  });
});
