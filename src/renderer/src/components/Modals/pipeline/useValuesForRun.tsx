// useValuesForRun.tsx — "Run" of a pipeline, from the list and from the
// editor: asks once for every {{placeholder}} its steps use, then hands the
// graph to lib/pipelineEngine.ts. The results cover the window; the list or
// editor stays open under them, with the run painted on the canvas.
import { useState, type ReactNode } from 'react';
import type { Pipeline } from '@shared/types';
import { collectPipelinePlaceholders, collectPipelinePlaceholdersUsedBy } from '../../../lib/utils';
import { hasRunnableNodes, runPipelineGraph } from '../../../lib/pipelineEngine';
import { NO_NAME } from '../../../lib/pipelineText';
import { persistSnippets } from '../../../lib/snippetsStore';
import { showToast } from '../../../lib/toast';
import { refreshComputedVariablesFor } from '../../../lib/variables';
import { state } from '../../../../modules/state';
import { ValuesDialog } from '../ValuesDialog';

type Runnable = Pick<Pipeline, 'name' | 'nodes' | 'edges' | 'maxConcurrency'>;

async function run(pipeline: Runnable, values?: Record<string, string>): Promise<void> {
  await runPipelineGraph(pipeline, pipeline.name || NO_NAME.pipeline, values);
  await persistSnippets({ silent: true });
}

export function useValuesForRun(): { runPipeline: (pipeline: Runnable) => Promise<void>; valuesDialog: ReactNode } {
  const [asking, setAsking] = useState<{ pipeline: Runnable; names: string[] } | null>(null);

  async function runPipeline(pipeline: Runnable) {
    if (!hasRunnableNodes(pipeline.nodes)) {
      showToast(pipeline.nodes.length ? 'Nothing left to run: the snippets of every step were deleted. Edit the pipeline first.' : 'Nothing to run yet: add a step first.', 'error');
      return;
    }
    const names = collectPipelinePlaceholders(pipeline.nodes, state.snippets);
    if (names.length === 0) {
      await run(pipeline);
      return;
    }
    await refreshComputedVariablesFor(names); // so the form starts from live values, not cached ones
    setAsking({ pipeline, names });
  }

  const valuesDialog = asking && (
    <ValuesDialog
      title={asking.pipeline.name || NO_NAME.pipeline}
      names={asking.names}
      usedBy={collectPipelinePlaceholdersUsedBy(asking.pipeline.nodes, state.snippets)}
      onCancel={() => setAsking(null)}
      onRun={(values) => {
        setAsking(null);
        void run(asking.pipeline, values);
      }}
    />
  );
  return { runPipeline, valuesDialog };
}
