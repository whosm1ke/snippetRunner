// RunOutput.tsx — the result of a snippet's latest one-shot run, under its
// row. Everything it shows is in the record (lib/runRecord.ts), which
// outlives the row: a filter can remove the row while the command runs.
import { ChevronDown, ChevronUp, FolderOpen } from 'lucide-react';
import type { Snippet } from '@shared/types';
import { StateIcon } from '../shared/StateIcon';
import { OutputPanel } from './OutputPanel';
import { prettyMaybeJson } from '../../lib/prettyJson';
import type { OutputBlock, RunRecord, RunSection } from '../../lib/runRecord';
import { chooseFolder } from '../../lib/snippetCommands';
import { bumpSnippetsVersion } from '../../store/useSnippetsVersion';

function Block({ block }: { block: OutputBlock }) {
  if (block.kind !== 'step') return <div className={block.kind}>{block.kind === 'stdout' ? prettyMaybeJson(block.text) : block.text}</div>;
  const state = block.code === null ? 'skipped' : block.code === 0 ? 'ok' : 'error';
  return (
    <div className="run-part">
      <span className="run-part-node"><StateIcon state={state} size={14} /></span>
      <div className="run-part-main">
        <div className="run-part-head">
          <span className="mono cut" data-tip-cut="">{block.command}</span>
          <span className="run-part-note">{block.code === null ? 'not run' : block.code === 0 ? '' : `exit ${block.code}`}</span>
        </div>
        {block.stdout && <div className="stdout">{prettyMaybeJson(block.stdout)}</div>}
        {block.stderr && <div className="stderr">{block.stderr}</div>}
      </div>
    </div>
  );
}

const ROLE = { before: 'runs before', after: 'runs after' };

function Section({ section }: { section: RunSection }) {
  return (
    <div className="run-part">
      <span className="run-part-node"><StateIcon state={section.status} size={14} /></span>
      <div className="run-part-main">
        <div className="run-part-head">
          <strong className="cut">{section.name}</strong>
          <span className="run-part-note">{section.role ? ROLE[section.role] : 'this one'}</span>
        </div>
        {section.blocks.map((b, i) => <Block key={i} block={b} />)}
      </div>
    </div>
  );
}

function Diff({ diff }: { diff: NonNullable<RunRecord['diff']> }) {
  return (
    <div className="diff-body">
      {diff.lines.length === 0 && <div className="plain">Same output as last time.</div>}
      {diff.lines.map((line, i) => (
        <div key={i} className={line.added ? 'diff-line-added' : 'diff-line-removed'}>{`${line.added ? '+' : '−'} ${line.text}`}</div>
      ))}
      {diff.partial && <div className="plain">Long output: only its beginning is kept in history, so only that part is compared.</div>}
    </div>
  );
}

export function RunOutput({ snippet, record }: { snippet: Snippet; record: RunRecord }) {
  const { diff } = record;
  return (
    <OutputPanel
      status={record.status}
      text={record.text}
      note={record.note}
      copyText={record.copyText}
      takeReveal={() => {
        const reveal = record.reveal;
        record.reveal = false;
        return reveal;
      }}
      onClose={() => {
        record.closed = true;
        bumpSnippetsVersion();
      }}
      actions={diff && (
        <button type="button" className="btn diff-toggle" aria-expanded={diff.open} onClick={() => { diff.open = !diff.open; bumpSnippetsVersion(); }}>
          <span>What changed</span>
          {diff.open ? <ChevronUp /> : <ChevronDown />}
        </button>
      )}
    >
      {record.offerFolder && !snippet.cwd && (
        <div className="run-folder">
          <span>It ran in your home folder. If it belongs to a project, choose the project’s folder.</span>
          <button type="button" className="btn btn-outline" onClick={() => void chooseFolder(snippet)}><FolderOpen /><span>Choose folder…</span></button>
        </div>
      )}
      {record.sections.length > 0 && (
        <div className="card-output-body" tabIndex={0} role="region" aria-label="Output">
          {diff?.open && <Diff diff={diff} />}
          {record.sections.map((s, i) => (record.sectioned ? <Section key={i} section={s} /> : s.blocks.map((b, j) => <Block key={`${i}.${j}`} block={b} />)))}
        </div>
      )}
    </OutputPanel>
  );
}
