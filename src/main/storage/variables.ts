// storage/variables.ts — reusable named placeholder values ({id,name,value,secret}).
// The schema itself (VariableSchema, @shared/types/variable.ts) is the
// single source of truth for both the Variable type and the
// backfill/coercion logic that runs on both read and write.
//
// A variable marked `secret` is encrypted at rest via Electron's
// `safeStorage` (DPAPI-backed on Windows, tied to the current Windows user
// account) — encrypted AFTER sanitizeVariable() on write (so the 2000-char
// cap applies to the plaintext, not the inflated ciphertext) and decrypted
// BEFORE being handed back on read; one that can't be decrypted reads as
// empty but is kept on disk until it is given a new value. A non-secret variable's value is never
// touched. This replaced the earlier "secret just means masked in the UI,
// still plain JSON on disk" behavior — see the README's Global variables
// section for the user-facing caveat that remains (no cross-machine sync,
// since a DPAPI blob only decrypts on the machine/account that wrote it).
import fs from 'node:fs';
import { safeStorage } from 'electron';
import { VARIABLES_FILE } from '../paths';
import { readJsonFileSafe, writeJsonFileAtomic } from '../json-file';
import { pushToWindow } from '../window-push';
import { keepInventedIds } from './ids';
import type { Variable } from '@shared/types';
import { VariableSchema } from '@shared/types';

const ENC_PREFIX = 'enc:'; // keep in sync with variable.ts's looser length cap for this prefix

/** Thin, still-exported wrapper around VariableSchema.parse(). */
export function sanitizeVariable(v: unknown): Variable {
  return VariableSchema.parse(v);
}

function encryptSecret(value: string): string {
  if (!value) return value;
  if (!safeStorage.isEncryptionAvailable()) return value; // no OS keychain available — falls back to plain storage rather than throwing
  return ENC_PREFIX + safeStorage.encryptString(value).toString('base64');
}

/** The plaintext, or null if it can't be decrypted here: corrupted, encrypted under a different Windows user/machine, or no keychain. */
function decryptSecret(value: string): string | null {
  if (!value.startsWith(ENC_PREFIX)) return value; // plaintext from before encryption existed, or written while unavailable
  if (!safeStorage.isEncryptionAvailable()) return null;
  try {
    return safeStorage.decryptString(Buffer.from(value.slice(ENC_PREFIX.length), 'base64'));
  } catch {
    return null;
  }
}

// Variable id -> its stored value, for secrets that can't be decrypted here.
// Everyone sees those as empty, and the next save of any variable would
// write that emptiness over a secret that may be fine on the machine, or
// under the account, it came from.
const undecryptable = new Map<string, string>();

export function readVariables(): Variable[] {
  if (!fs.existsSync(VARIABLES_FILE)) return [];
  const parsed = readJsonFileSafe<Variable[]>(VARIABLES_FILE, [], Array.isArray);
  const variables = parsed.map(sanitizeVariable).map((v) => {
    undecryptable.delete(v.id);
    if (!v.secret) return v;
    const value = decryptSecret(v.value);
    if (value === null) undecryptable.set(v.id, v.value);
    return { ...v, value: value ?? '' };
  });
  keepInventedIds(parsed, () => writeVariables(variables));
  return variables;
}

export function writeVariables(vars: unknown): Variable[] {
  const sanitized = Array.isArray(vars) ? vars.map(sanitizeVariable) : [];
  const toDisk = sanitized.map((v) => (v.secret ? { ...v, value: (!v.value && undecryptable.get(v.id)) || encryptSecret(v.value) } : v));
  writeJsonFileAtomic(VARIABLES_FILE, toDisk);
  return sanitized; // callers always get plaintext back, never the on-disk ciphertext
}

/** The main process's own way to change variables — same contract as snippets.ts's updateSnippets(). */
export function updateVariables(mutate: (variables: Variable[]) => Variable[] | null): Variable[] {
  const current = readVariables();
  const next = mutate(current);
  if (!next) return current;
  const saved = writeVariables(next);
  pushToWindow('variables-refreshed', saved);
  return saved;
}

/** Whether this machine can actually encrypt secrets — surfaced to the renderer so it can warn rather than silently storing plaintext. */
export function isSecretEncryptionAvailable(): boolean {
  return safeStorage.isEncryptionAvailable();
}
