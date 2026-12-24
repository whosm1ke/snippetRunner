// storage/pipelines.ts — saved visual pipelines: read/write. The schema
// itself (PipelineSchema, @shared/types/pipeline.ts) is the single source of
// truth for both the Pipeline type and the backfill/coercion logic that runs
// on both read and write — see that file's own header comment. A pipeline is
// a small graph of existing snippets (nodes, positioned on the editor
// canvas) connected by edges that each carry a condition ('success' |
// 'failure' | 'always' | 'exitCode' | 'outputContains'), letting a run
// branch instead of just chaining linearly like runBefore/runAfterThis does.
// Like groups.ts, a node is just a pointer (snippetId) — never a copy of the
// snippet — so a pipeline always reflects each member's current
// command/tag/etc., and a node whose snippet was deleted is simply skipped
// wherever the pipeline is resolved into something runnable (see
// pipeline-engine.ts on the renderer side).
import fs from 'node:fs';
import { PIPELINES_FILE } from '../paths';
import { readJsonFileSafe, writeJsonFileAtomic } from '../json-file';
import { pushToWindow } from '../window-push';
import { keepInventedIds } from './ids';
import { mergeRunStats } from './run-stats';
import type { Pipeline } from '@shared/types';
import { PipelineSchema } from '@shared/types';

/** Thin, still-exported wrapper around PipelineSchema.parse(). */
export function sanitizePipeline(p: unknown): Pipeline {
  return PipelineSchema.parse(p);
}

/** What a new library starts with: the smallest pipeline that shows what they are for. Its steps are ready-made snippets of snippets.ts. */
const FIRST_PIPELINE = {
  id: 'check-connection',
  name: 'Check my connection',
  description: 'Asks for your address on the internet. If that works, it tests the connection further; if not, it shows your network settings.',
  nodes: [
    { id: 'address', kind: 'step', snippetId: 'public-ip', x: 24, y: 64 },
    { id: 'online', kind: 'step', snippetId: 'network-status', x: 264, y: 24 },
    { id: 'offline', kind: 'step', snippetId: 'ip-config', x: 264, y: 104 },
  ],
  edges: [
    { id: 'works', from: 'address', to: 'online', condition: 'success' },
    { id: 'fails', from: 'address', to: 'offline', condition: 'failure' },
  ],
};

/** For a library that is being created: called by snippets.ts, never for one that exists. */
export function addFirstPipeline(): void {
  if (!fs.existsSync(PIPELINES_FILE)) writePipelines([FIRST_PIPELINE]);
}

export function readPipelines(): Pipeline[] {
  if (!fs.existsSync(PIPELINES_FILE)) return [];
  const parsed = readJsonFileSafe<Pipeline[]>(PIPELINES_FILE, [], Array.isArray);
  const pipelines = parsed.map(sanitizePipeline);
  keepInventedIds(parsed, () => writePipelines(pipelines));
  return pipelines;
}

export function writePipelines(pipelines: unknown): Pipeline[] {
  const sanitized = Array.isArray(pipelines) ? pipelines.map(sanitizePipeline) : [];
  writeJsonFileAtomic(PIPELINES_FILE, sanitized);
  return sanitized;
}

/** The main process's own way to change pipelines — same contract as snippets.ts's updateSnippets(). */
export function updatePipelines(mutate: (pipelines: Pipeline[]) => Pipeline[] | null): Pipeline[] {
  const current = readPipelines();
  const next = mutate(current);
  if (!next) return current;
  const saved = writePipelines(next);
  pushToWindow('pipelines-changed', saved);
  return saved;
}

/** Saves the window's whole edited list, keeping newer schedule stats that the main process wrote since the window last loaded it. */
export function savePipelinesFromWindow(pipelines: unknown): Pipeline[] {
  if (!Array.isArray(pipelines)) throw new Error('Pipelines payload must be an array.');
  return writePipelines(mergeRunStats(pipelines.map(sanitizePipeline), readPipelines()));
}
