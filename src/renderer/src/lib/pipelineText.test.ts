import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { PipelineEdge, PipelineNode } from '@shared/types';

// state.ts reads localStorage as it loads, so the module comes in after it exists.
let unsavedPipelineText: typeof import('./pipelineText').unsavedPipelineText;
let whyNotRun: typeof import('./pipelineText').whyNotRun;
beforeAll(async () => {
  vi.stubGlobal('localStorage', { getItem: () => null });
  ({ unsavedPipelineText, whyNotRun } = await import('./pipelineText'));
});

describe('unsavedPipelineText', () => {
  const of = (nodes: number, edges: number, more = {}) =>
    unsavedPipelineText({ isNew: true, name: 'morning check', nodes: Array(nodes).fill({}) as PipelineNode[], edges: Array(edges).fill({}) as PipelineEdge[], ...more });

  it('counts what would be lost', () => {
    expect(of(3, 2)).toBe('“morning check” has 3 steps and 2 connections that are not saved yet.');
    expect(of(1, 0)).toBe('“morning check” has 1 step that is not saved yet.');
    expect(of(2, 1, { name: ' ' })).toBe('This pipeline has 2 steps and 1 connection that are not saved yet.');
    expect(of(0, 0)).toBe('“morning check” is not saved yet.');
  });

  it('does not count for a saved pipeline: most of it is not new', () => {
    expect(of(3, 2, { isNew: false })).toBe('“morning check” has changes that are not saved yet.');
  });
});

describe('whyNotRun', () => {
  const link = (from: string, condition: PipelineEdge['condition'] = 'success') => ({ id: from, from, to: 'x', condition, value: null }) as PipelineEdge;

  it('tells a branch that was not taken from one that was cut off', () => {
    expect(whyNotRun([link('a', 'failure')], new Map([['a', 'ok']]))).toBe('not needed');
    expect(whyNotRun([link('a', 'outputContains')], new Map([['a', 'ok']]))).toBe('not needed');
    expect(whyNotRun([link('a')], new Map([['a', 'error']]))).toBe('not run, the step before it failed');
    expect(whyNotRun([link('a')], new Map([['a', 'skipped']]))).toBe('not run, the step before it didn’t run');
    expect(whyNotRun([link('a')], new Map())).toBe('not run, the step before it didn’t run');
  });
});
