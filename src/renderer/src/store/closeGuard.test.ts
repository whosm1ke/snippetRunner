import { describe, it, expect } from 'vitest';
import { createCloseGuard } from './closeGuard';

describe('createCloseGuard', () => {
  it('lets a form close when nobody watches it', () => {
    expect(createCloseGuard().hasUnsavedEdits()).toBe(false);
  });

  it('asks the open form each time, not once', () => {
    const guard = createCloseGuard();
    let dirty = false;
    guard.watch(() => dirty);
    expect(guard.hasUnsavedEdits()).toBe(false);
    dirty = true;
    expect(guard.hasUnsavedEdits()).toBe(true);
  });

  it('forgets a form that closed, but not the one that replaced it', () => {
    const guard = createCloseGuard();
    const unwatchFirst = guard.watch(() => true);
    const unwatchSecond = guard.watch(() => true);
    unwatchFirst(); // React unmounts the old form after mounting the new one
    expect(guard.hasUnsavedEdits()).toBe(true);
    unwatchSecond();
    expect(guard.hasUnsavedEdits()).toBe(false);
  });
});
