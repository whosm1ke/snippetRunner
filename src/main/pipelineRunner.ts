// pipelineRunner.ts — the main process's UNATTENDED (scheduled) pipeline
// runner: drives @shared/pipelineWalk.ts's pure graph-walking core with a
// `runNode` callback that executes each node directly (no IPC, no UI —
// there's no renderer surface driving this). This is
// lib/pipelineEngine.ts's twin for the process boundary: same shared walk
// logic, a different `runNode` because main can't render a live row or
// wait on a human's click. A 'gate' node here is auto-treated as "not
// approved" (skipped) — same "no prompting outside an attended context"
// rule as an unresolved `{{placeholder}}` in every other unattended path.
//
// A pipeline can take hours (delay nodes), so nothing read from disk is kept
// for later: each node looks up its snippet and the variables when its turn
// comes. That is also what hands a value captured by one step to the next.
import { readPipelines } from './storage/pipelines';
import { findSnippet, recordSnippetRun } from './storage/snippets';
import { readVariables } from './storage/variables';
import { readGroups } from './storage/groups';
import { currentSecrets, logRun } from './run-log';
import { walkPipeline, withRetries, sleep, type NodeOutcome } from '@shared/pipelineWalk';
import { runnableTextOf } from '@shared/placeholders';
import { executeSnippetOnce, applyCaptures, hasPlaceholders, resolveSnippetForUnattended } from './unattendedRun';
import type { Pipeline, PipelineNode, Snippet, ParamValues, RunResult } from '@shared/types';

/** Runs one snippet of a pipeline, or returns null if a `{{placeholder}}` in it has no value: this schedule's own fixed values first, then the saved global variables. */
async function runSnippetNode(snippet: Snippet, paramValues: ParamValues | undefined, retries = 0, retryDelaySeconds = 0): Promise<RunResult | null> {
  let runnable = snippet;
  if (hasPlaceholders(snippet)) {
    const { snippet: resolved, missing } = resolveSnippetForUnattended(snippet, readVariables(), paramValues);
    if (missing.length > 0) return null;
    runnable = resolved;
  }
  const result = await withRetries(() => executeSnippetOnce(runnable), (r) => r.code === 0, retries, retryDelaySeconds);
  if (snippet.captures) applyCaptures(snippet, `${result.stdout}\n${result.stderr}`);
  recordSnippetRun(snippet.id);
  return result;
}

/**
 * Runs `{nodes, edges}` unattended — used both for a top-level scheduled
 * pipeline (scheduler.ts's tick) and recursively for a 'pipeline'-kind
 * node's sub-pipeline. `paramValues` is the top-level pipeline's own
 * `schedule.paramValues` (fixed overrides set once for this schedule, see
 * paramValues.ts) — threaded into every nested sub-pipeline call too, since
 * there's no separate per-sub-pipeline schedule to collect its own from.
 */
async function runPipelineUnattended(
  pipeline: Pick<Pipeline, 'nodes' | 'edges' | 'maxConcurrency'>,
  visitedPipelineIds: Set<string>,
  paramValues?: ParamValues
): Promise<{ ran: number; success: boolean }> {
  async function runNode(node: PipelineNode): Promise<NodeOutcome> {
    if (node.kind === 'delay') {
      await sleep(node.delaySeconds * 1000);
      return { kind: 'ran', result: { code: 0, stdout: '', stderr: '' } };
    }
    if (node.kind === 'gate') {
      // Nowhere to ask — a gate never fires unattended.
      return { kind: 'skipped' };
    }
    if (node.kind === 'pipeline') {
      const sub = readPipelines().find((p) => p.id === node.subPipelineId);
      if (!sub || visitedPipelineIds.has(sub.id)) return { kind: 'skipped' };
      const subStats = await runPipelineUnattended(sub, new Set([...visitedPipelineIds, sub.id]), paramValues);
      // Nothing ran, so there is no success to report — calling it one would
      // let "on success" steps (a deploy, say) go ahead on the strength of it.
      if (subStats.ran === 0) return { kind: 'skipped' };
      return { kind: 'ran', result: { code: subStats.success ? 0 : 1, stdout: '', stderr: '' } };
    }

    if (node.kind === 'group') {
      const group = readGroups().find((g) => g.id === node.groupId);
      // Sequential, same as every other "run a group unattended" path in
      // this app (triggerServer.ts's /run-group, main/groupRunner.ts) —
      // and success iff every member that actually ran (not itself skipped
      // for a missing placeholder) succeeded, same "aggregate as one
      // RunResult" rule the 'pipeline' case above uses for its own sub-run.
      let anyRan = false;
      let allOk = true;
      for (const id of group?.snippetIds ?? []) {
        const member = findSnippet(id);
        // eslint-disable-next-line no-await-in-loop
        const result = member && (await runSnippetNode(member, paramValues));
        if (!result) continue;
        anyRan = true;
        if (result.code !== 0) allOk = false;
      }
      if (!anyRan) return { kind: 'skipped' };
      return { kind: 'ran', result: { code: allOk ? 0 : 1, stdout: '', stderr: '' } };
    }

    // 'step'. A deleted snippet is a skip like any other, i.e. a dead end.
    // Taking its node out of the graph instead would leave the steps after
    // it with no incoming link, and a step without one runs unconditionally.
    const snippet = findSnippet(node.snippetId);
    const result = snippet && (await runSnippetNode(snippet, paramValues, node.retries, node.retryDelaySeconds));
    return result ? { kind: 'ran', result } : { kind: 'skipped' };
  }

  const stats = await walkPipeline(pipeline.nodes, pipeline.edges, { runNode, maxConcurrency: pipeline.maxConcurrency });
  return { ran: stats.ran, success: stats.success };
}

/** Runs a scheduled pipeline top-to-bottom and logs one aggregate history entry (not one per step — a pipeline run reads as a single unit, same spirit as a multi-step snippet's own sequence-level history entry). */
export async function runScheduledPipeline(pipeline: Pipeline): Promise<void> {
  const startedAt = Date.now();
  // Taken before the run, so the entry shows what was there when it started.
  const command = pipeline.nodes
    .map((n) => {
      if (n.kind !== 'step') return `[${n.kind}]`;
      const s = findSnippet(n.snippetId);
      return s ? runnableTextOf(s) : '[deleted snippet]';
    })
    .join('\n---\n');
  const { ran, success } = await runPipelineUnattended(pipeline, new Set([pipeline.id]), pipeline.schedule?.paramValues);

  logRun({
    snippetId: null,
    snippetName: `${pipeline.name || '(untitled pipeline)'} (scheduled pipeline)`,
    command,
    exitCode: success ? 0 : 1,
    startedAt,
    stdout: `${ran} step(s) ran.`,
    stderr: success ? '' : 'One or more steps failed.',
    secretsBefore: currentSecrets(),
  });
}
