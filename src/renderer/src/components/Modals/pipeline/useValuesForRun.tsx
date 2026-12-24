// useValuesForRun.tsx — "Run" of a pipeline, from the list and from the editor:
// asks once for every {{placeholder}} its steps use, then hands the graph to
// lib/pipelineEngine.ts.
import { useState } from 'react';
import type { Pipeline, PipelineNode, PipelineEdge, Snippet } from '@shared/types';
import { collectPipelinePlaceholders, collectPipelinePlaceholdersUsedBy } from '../../../lib/utils';
import { ParamForm } from '../../Card/ParamForm';
import { Dialog } from '../../shared/Dialog';
import { showToast } from '../../../lib/toast';
import { closePipelinesForRun } from '../../../store/usePipelinesStore';
import { state } from '../../../../modules/state';
import { persistSnippets } from '../../../lib/snippetsStore';
import { hasRunnableNodes, runPipelineGraph } from '../../../lib/pipelineEngine';
import { useEscapeLayer } from '../../../hooks/useEscapeLayer';
import { refreshComputedVariablesFor } from '../../../lib/variables';

/**
 * Every `{{placeholder}}` used anywhere in this pipeline is collected and
 * prompted for ONCE, up front, rather than skipping every parameterized
 * step — a small modal (reusing Card.tsx's own ParamForm) gates the actual
 * run behind it when there's at least one name to collect. Shared by the
 * list's "Run" and the editor's "Run", which otherwise duplicate this
 * exact gate/run/persist sequence.
 *
 * `closeScreenFirst` used to always be true — this screen and the results
 * modal were both full-window overlays at the SAME z-index, so leaving the
 * screen open would bury the results underneath it. Now that `.modal-overlay`
 * renders above `.screen` (see style.css), EditorView passes `false`
 * instead: leaving the canvas mounted during a run is what lets
 * lib/pipelineEngine.ts's live run-status classes (pf-run-active/ok/error/
 * skipped) actually paint onto something — closing the screen first would
 * unmount the canvas before the run even starts, silently making that live
 * visualization a no-op (exactly what happened before this fix). ListView
 * has no canvas open to visualize onto in the first place, so it keeps
 * closing first, same as GroupsModal.tsx's own runGroup().
 */
export function useValuesForRun() {
  const [gate, setGate] = useState<{
    nodes: PipelineNode[];
    edges: PipelineEdge[];
    maxConcurrency: number;
    names: string[];
    usedBy: Record<string, string[]>;
    closeScreenFirst: boolean;
  } | null>(null);
  useEscapeLayer(gate !== null, () => setGate(null));

  async function runWithGate(pipeline: Pick<Pipeline, 'nodes' | 'edges' | 'maxConcurrency'>, closeScreenFirst = true) {
    // Before anything closes: with no run there are no results to come back from.
    if (!hasRunnableNodes(pipeline.nodes)) {
      showToast('This pipeline has no valid steps left to run — edit it first', 'error');
      return;
    }
    const names = collectPipelinePlaceholders(pipeline.nodes, state.snippets as Snippet[]);
    if (names.length === 0) {
      if (closeScreenFirst) closePipelinesForRun();
      await runPipelineGraph(pipeline.nodes, pipeline.edges, { maxConcurrency: pipeline.maxConcurrency });
      await persistSnippets({ silent: true });
      return;
    }
    // See Card.tsx's own handleRunClick for why — a computed variable's
    // prefill should reflect a live value, not a stale cached one.
    await refreshComputedVariablesFor(names);
    const usedBy = collectPipelinePlaceholdersUsedBy(pipeline.nodes, state.snippets as Snippet[]);
    setGate({ nodes: pipeline.nodes, edges: pipeline.edges, maxConcurrency: pipeline.maxConcurrency, names, usedBy, closeScreenFirst });
  }

  const gateModal = gate && (
    <Dialog labelledBy="pipelineValuesTitle" onRequestClose={() => setGate(null)}>
        <h2 id="pipelineValuesTitle">Values for this run</h2>
        <p className="field-hint">Collected once for every parameterized step in this pipeline — see which step each value is for under its name.</p>
        <ParamForm
          names={gate.names}
          usedBy={gate.usedBy}
          onCancel={() => setGate(null)}
          onRun={async (values) => {
            const { nodes, edges, maxConcurrency, closeScreenFirst } = gate;
            setGate(null);
            if (closeScreenFirst) closePipelinesForRun();
            await runPipelineGraph(nodes, edges, { maxConcurrency, values });
            await persistSnippets({ silent: true });
          }}
        />
    </Dialog>
  );

  return { runWithGate, gateModal };
}
