// storage/app-settings.ts — small app-level preferences: the custom hotkey,
// the first-run tray-hint flag, the launcher window's last resized size and
// the external trigger server's config. Not snippet data, not a UI
// preference — its own tiny file.
import crypto from 'node:crypto';
import { APP_SETTINGS_FILE } from '../paths';
import { readJsonFileSafe, writeJsonFileAtomic, StorageError } from '../json-file';
import type { AppSettings } from '@shared/types';

export const DEFAULT_APP_SETTINGS: AppSettings = {
  hotkey: 'Control+Shift+Space',
  hasShownTrayHint: false,
  windowSize: null,
  trigger: { enabled: false, port: 7411, token: '' },
};

export function newTriggerToken(): string {
  return crypto.randomBytes(24).toString('hex');
}

// The settings in effect, as last read or changed. Settings are needed to
// start the app at all, so — unlike the lists — an unreadable file falls
// back to this (or to the defaults) for the session instead of throwing.
let current: AppSettings = DEFAULT_APP_SETTINGS;

function readFromDisk(): AppSettings {
  const parsed = readJsonFileSafe<Partial<AppSettings>>(APP_SETTINGS_FILE, {}, (v) => Boolean(v) && typeof v === 'object');
  // A shallow spread would drop trigger.port/token entirely if an
  // older-schema file predates the `trigger` field, or replace the whole
  // sub-object if only part of it was ever saved — merge it one level
  // deeper so a partially-populated or missing `trigger` still backfills
  // cleanly, same spirit as the zod-schema sanitizers elsewhere in this app.
  const trigger = { ...DEFAULT_APP_SETTINGS.trigger, ...(parsed.trigger || {}) };
  const settings: AppSettings = { ...DEFAULT_APP_SETTINGS, ...parsed, trigger };
  if (!trigger.token) {
    // Saved right away: a token invented again on every read would differ
    // from the one the user has just copied out of Settings.
    trigger.token = current.trigger.token || newTriggerToken();
    write(settings);
  }
  return settings;
}

function write(settings: AppSettings): void {
  try {
    writeJsonFileAtomic(APP_SETTINGS_FILE, settings);
  } catch (err) {
    console.error('Failed to write app settings:', err);
  }
}

export function readAppSettings(): AppSettings {
  try {
    current = readFromDisk();
  } catch (err) {
    if (!(err instanceof StorageError)) throw err;
  }
  return structuredClone(current);
}

/** Changes some settings on top of what is saved now, without a gap between the read and the write. If the file can't be read, the change applies to this session only: writing would replace settings nobody has seen. */
export function updateAppSettings(change: (settings: AppSettings) => AppSettings): AppSettings {
  let readable = true;
  try {
    current = readFromDisk();
  } catch (err) {
    if (!(err instanceof StorageError)) throw err;
    readable = false;
  }
  current = change(structuredClone(current));
  if (readable) write(current);
  return structuredClone(current);
}
