// env-utils.ts — a snippet's own environment variables: from the ordered
// {key,value} list the editor and storage use to a plain object, and layered
// on top of this process's environment for a child to run in.
import type { EnvVar } from '@shared/types';

export function envListToObject(envList: EnvVar[] | null | undefined): Record<string, string> | null {
  if (!Array.isArray(envList)) return null;
  const obj: Record<string, string> = {};
  envList.forEach(({ key, value }) => {
    if (key) obj[key] = value ?? '';
  });
  return Object.keys(obj).length ? obj : null;
}

/** `base` with `extra` on top. Windows treats names case-insensitively, a plain object doesn't: with both `TEMP` and `temp` in it, which one the child gets is down to sorting — so a same-name entry is replaced, whatever its case. */
export function layerEnv(base: NodeJS.ProcessEnv, extra: Record<string, string> | null): NodeJS.ProcessEnv {
  if (!extra) return { ...base };
  const replaced = new Set(Object.keys(extra).map((key) => key.toLowerCase()));
  const kept = Object.entries(base).filter(([key]) => !replaced.has(key.toLowerCase()));
  return { ...Object.fromEntries(kept), ...extra };
}
