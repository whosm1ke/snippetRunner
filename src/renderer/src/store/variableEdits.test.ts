import { describe, it, expect } from 'vitest';
import type { Variable } from '@shared/types';
import { VariableSchema } from '@shared/types';
import { VARIABLE_LIMITS, applyVariablePatches, nameProblem, tooLongProblem } from './variableEdits';

const v = (id: string, name = id, value = '1', over: Partial<Variable> = {}): Variable => ({ id, name, value, secret: false, computed: null, ...over });

describe('applyVariablePatches', () => {
  it('changes the variable with that id, wherever it is now', () => {
    const patches = new Map([['b', { value: 'new' }]]);
    expect(applyVariablePatches([v('b'), v('a')], [], patches).saved).toEqual([v('b', 'b', 'new'), v('a')]);
  });

  it('keeps an added row out of the file until something is typed in it', () => {
    const blank = v('n', '', '');
    expect(applyVariablePatches([v('a')], [blank], new Map())).toEqual({ saved: [v('a')], unsaved: [blank] });
    expect(applyVariablePatches([v('a')], [blank], new Map([['n', { name: 'x' }]]))).toEqual({ saved: [v('a'), v('n', 'x', '')], unsaved: [] });
  });

  it('merges computed settings and can remove them', () => {
    const computed = { snippetId: 's', refreshMode: 'interval' as const, intervalMinutes: 5, lastRefreshedAt: 'now' };
    expect(applyVariablePatches([v('a', 'a', '1', { computed })], [], new Map([['a', { computed: { intervalMinutes: 9 } }]])).saved[0].computed).toEqual({ ...computed, intervalMinutes: 9 });
    expect(applyVariablePatches([v('a')], [], new Map([['a', { computed: { snippetId: 's' } }]])).saved[0].computed).toEqual({ snippetId: 's', refreshMode: 'manual', intervalMinutes: 60, lastRefreshedAt: null });
    expect(applyVariablePatches([v('a', 'a', '1', { computed })], [], new Map([['a', { computed: null }]])).saved[0].computed).toBeNull();
  });
});

describe('messages', () => {
  it('names a name that no placeholder can match, a duplicate and a missing name', () => {
    expect(nameProblem(v('a', 'my server'), [])).toMatch(/\{\{my server\}\} will not be filled in/);
    const all = [v('a', 'x'), v('b', 'x')];
    expect(nameProblem(all[0], all)).toBeNull();
    expect(nameProblem(all[1], all)).toMatch(/only the first one is used/);
    expect(nameProblem(v('a', ''), [])).toMatch(/Give it a name/);
    expect(nameProblem(v('a', '', ''), [])).toBeNull();
  });

  it('refuses exactly what storage would cut', () => {
    const name = 'n'.repeat(VARIABLE_LIMITS.name);
    const value = 'v'.repeat(VARIABLE_LIMITS.value);
    expect(VariableSchema.parse({ name, value })).toMatchObject({ name, value });
    expect(tooLongProblem({ name, value })).toBeNull();
    expect(VariableSchema.parse({ value: value + 'v' }).value).toBe(value);
    expect(tooLongProblem({ value: value + 'v' })).toMatch(/2001 characters, the limit is 2000/);
    expect(tooLongProblem({ name: name + 'n' })).toMatch(/the limit is 100/);
  });
});
