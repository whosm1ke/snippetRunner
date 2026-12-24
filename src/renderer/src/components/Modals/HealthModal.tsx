// HealthModal.tsx — the Problems screen ("Health" up to 1.1.0): looks through
// the library for what doesn't show until something runs (healthIssues.ts says
// what). It changes nothing itself; every row leads to the snippet's editor
// and to what its last run printed.
import { useEffect, useRef, useState } from 'react';
import { CircleCheck, RotateCcw } from 'lucide-react';
import type { Snippet } from '@shared/types';
import { EmptyState } from '../shared/EmptyState';
import { StateIcon } from '../shared/StateIcon';
import { errorText } from '../../lib/errors';
import { useScreenOpenAnimation } from '../../lib/screenAnimation';
import { loadSnippets } from '../../lib/snippetsStore';
import { openModal } from '../../store/useEditorStore';
import { openHistory } from '../../store/useHistoryStore';
import { useHealthStore, closeHealth } from '../../store/useHealthStore';
import { state } from '../../../modules/state';
import { CantRead } from './CantRead';
import { Screen } from './Screen';
import { findIssues, localFolderToCheck, type SnippetIssues } from './healthIssues';

type Scan =
  | { status: 'scanning'; found: SnippetIssues[] | null; checked: number }
  | { status: 'done'; found: SnippetIssues[]; checked: number }
  | { status: 'failed'; what: string; why: string };

async function scan(): Promise<Scan> {
  if (state.snippetsStatus === 'failed') await loadSnippets(); // the other file it depends on, and the only way to read it again from here
  if (state.snippetsStatus === 'failed') return { status: 'failed', what: 'your snippets', why: state.snippetsError };
  const snippets: Snippet[] = [...state.snippets];
  try {
    const history = await window.electronAPI.getHistory();
    const folders = Array.from(new Set(snippets.map(localFolderToCheck).filter((f) => f !== null)));
    const exists = await Promise.all(folders.map((f) => window.electronAPI.pathExists(f)));
    const missing = new Set(folders.filter((_, i) => !exists[i]));
    return { status: 'done', found: findIssues(snippets, history, missing), checked: snippets.length };
  } catch (err) {
    console.error('Health scan failed:', err);
    return { status: 'failed', what: 'the run history', why: errorText(err) };
  }
}

function noteFor(result: Scan): string {
  if (result.status === 'scanning') return 'Scanning…';
  if (result.status === 'failed') return '';
  const { length } = result.found;
  if (length > 0) return length === 1 ? '1 snippet needs a look' : `${length} snippets need a look`;
  return `${result.checked} snippet${result.checked === 1 ? '' : 's'} checked`;
}

function Row({ item, first, last }: { item: SnippetIssues; first: boolean; last: boolean }) {
  const { snippet, state: icon, texts, folderGone, run } = item;
  const name = snippet.name || '(untitled)';
  return (
    <div className={['health-row rail-row', first && 'rail-first', last && 'rail-last'].filter(Boolean).join(' ')} role="group" aria-label={name}>
      <div className="rail-node"><StateIcon state={icon} label={icon === 'error' ? 'Last run failed' : undefined} /></div>
      <div className="rail-main two-line-row">
        <div className="two-line-text">
          <div className="health-row-name cut" data-tip-cut="">{snippet.icon && `${snippet.icon} `}{name}</div>
          {texts.map((text) => <div className="health-row-issue cut" data-tip-cut="" key={text}>{text}</div>)}
        </div>
        {run && <button type="button" className="btn" onClick={() => void openHistory(run.id)}>Show output</button>}
        <button type="button" className="btn btn-outline" onClick={() => openModal(snippet, folderGone ? 'folder' : 'name')}>Edit</button>
      </div>
    </div>
  );
}

export function HealthModal() {
  const { open } = useHealthStore();
  const [result, setResult] = useState<Scan>({ status: 'scanning', found: null, checked: 0 });
  const latestScan = useRef(0); // a scan that was overtaken, or finished after closing, is ignored

  async function rescan() {
    const mine = ++latestScan.current;
    setResult((r) => ({ status: 'scanning', found: r.status === 'failed' ? null : r.found, checked: 0 })); // what was found stays in view meanwhile
    const next = await scan();
    if (mine === latestScan.current) setResult(next);
  }

  useEffect(() => {
    if (open) void rescan();
    else setResult({ status: 'scanning', found: null, checked: 0 });
    return () => { latestScan.current++; };
  }, [open]);

  const skipAnim = useScreenOpenAnimation(open);
  if (!open) return null;

  return (
    <Screen
      title="Problems"
      note={noteFor(result)}
      skipAnim={skipAnim}
      onBack={closeHealth}
      actions={<button type="button" className="btn" disabled={result.status === 'scanning'} onClick={() => void rescan()}><RotateCcw /><span>Scan again</span></button>}
    >
      <div className="screen-body two-line-rows">
        {result.status === 'failed' && <CantRead what={result.what} text={result.why} onRetry={() => void rescan()} />}
        {result.status === 'done' && result.found.length === 0 && (
          <EmptyState icon={<CircleCheck size={26} />} title="Everything looks fine" text="No missing folders, no broken links, and no snippet failed on its last run." />
        )}
        {result.status !== 'failed' && result.found?.map((item, i, all) => <Row key={item.snippet.id} item={item} first={i === 0} last={i === all.length - 1} />)}
      </div>
    </Screen>
  );
}
