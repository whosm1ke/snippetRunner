// TerminalHistoryModal.tsx — the Import screen: commands already typed into
// PowerShell and Git Bash on this computer (main/shell/history-import.ts), to
// be checked off and saved as one snippet, a step per line.
import { useCallback, useEffect, useState } from 'react';
import { Search, SquareTerminal, X } from 'lucide-react';
import type { HistorySource, Snippet } from '@shared/types';
import { errorText } from '../../lib/errors';
import { useScreenOpenAnimation } from '../../lib/screenAnimation';
import { showSnippet } from '../../lib/listView';
import { showToast } from '../../lib/toast';
import { newId } from '../../lib/utils';
import { openModal } from '../../store/useEditorStore';
import { closeTerminalHistory, useTerminalHistoryStore } from '../../store/useTerminalHistoryStore';
import { EmptyState } from '../shared/EmptyState';
import { changeSnippets } from '../shared/saveSnippets';
import { tooLongMessage } from '../shared/tooLong';
import { useSaveOnce } from '../shared/useSaveOnce';
import { CantRead } from './CantRead';
import { Screen } from './Screen';
import { LIMITS } from './editorForm';
import { commandLine } from './historyRows';

interface Line {
  key: string;
  shell: HistorySource['shell'];
  label: string;
  text: string;
}

/** Why the checked lines can't become one snippet; null when they can. */
function importProblem(lines: Line[]): string | null {
  const labels = Array.from(new Set(lines.map((l) => l.label)));
  if (labels.length > 1) return `These commands come from ${labels.join(' and ')}, and a snippet runs in one shell. Keep only the ones from one of them.`;
  if (lines.length > LIMITS.steps) return `A snippet can have up to ${LIMITS.steps} steps, and ${lines.length} commands are checked. Uncheck ${lines.length - LIMITS.steps} of them.`;
  const tooLong = lines.map((l) => tooLongMessage(l.text, LIMITS.command)).find(Boolean);
  return tooLong ? `One of the checked commands can’t be saved. ${tooLong}.` : null;
}

function blankSnippet(name: string, shell: HistorySource['shell'], lines: string[]): Snippet {
  return {
    id: newId('snip'),
    name,
    tag: 'imported',
    command: lines.join('\n'),
    pinned: false,
    runCount: 0,
    lastRunAt: null,
    cwd: null,
    shell,
    elevated: false,
    steps: lines.length > 1 ? lines : null,
    stdin: null,
    icon: null,
    notes: 'Created from terminal history.',
    env: null,
    expect: null,
    runAfterThis: null,
    runBefore: null,
    stopOnStepError: false,
    schedule: null,
    background: false,
    autoRestart: false,
    externalSource: null,
    captures: null,
    ssh: null,
  };
}

/** What the shells remember, read anew each time the screen opens: it keeps growing while the app runs. */
function useShellHistory(open: boolean): { lines: Line[] | null; error: string | null; read: () => void } {
  const [lines, setLines] = useState<Line[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const read = useCallback(() => {
    setError(null);
    window.electronAPI.getShellHistory().then(
      (sources) => setLines(sources.flatMap(({ shell, label, lines: texts }) => texts.map((text, i) => ({ key: `${shell}:${i}:${text}`, shell, label, text })))),
      (err) => {
        console.error('Reading shell history failed:', err);
        setError(errorText(err));
      },
    );
  }, []);
  useEffect(() => { if (open) read(); }, [open, read]);
  return { lines, error, read };
}

/** What several checked lines become: `texts` in the order they will run. */
function stepsNote(texts: string[]): string {
  const short = (text: string) => { const line = commandLine(text); return line.length > 32 ? `${line.slice(0, 31)}…` : line; };
  const named = texts.slice(0, 3).map(short).join(', then ') + (texts.length > 3 ? ' and so on' : '');
  return `Runs ${texts.length === 2 ? 'both' : `all ${texts.length}`}, in the order you typed them: ${named}. For separate snippets, create them one at a time.`;
}

export function TerminalHistoryModal() {
  const { open } = useTerminalHistoryStore();
  const { lines, error, read } = useShellHistory(open);
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [name, setName] = useState('');
  const saveOnce = useSaveOnce();

  useEffect(() => {
    if (!open) return;
    setSelected(new Set());
    setQuery('');
    setName('');
  }, [open]);

  const skipAnim = useScreenOpenAnimation(open);
  if (!open) return null;

  const q = query.trim().toLowerCase();
  const visible = (lines ?? []).filter((l) => !q || l.text.toLowerCase().includes(q));
  const hasLines = error === null && lines !== null && lines.length > 0;

  const chosen = (lines ?? []).filter((l) => selected.has(l.key));
  // The list has the newest first; the steps go in the order they were typed.
  const texts = chosen.map((l) => l.text).reverse();
  const problem = importProblem(chosen);

  function toggle(key: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (!next.delete(key)) next.add(key);
      return next;
    });
  }

  async function createSnippet(openInEditor: boolean) {
    if (problem) {
      showToast(problem, 'error');
      return;
    }
    const finalName = name.trim() || (texts.length === 1 ? texts[0].slice(0, 60) : `Imported (${texts.length} steps)`);
    const snippet = blankSnippet(finalName, chosen[0].shell, texts);
    await changeSnippets((list) => [...list, snippet]);
    showToast(`Created “${finalName}”`, 'success');
    closeTerminalHistory();
    showSnippet(snippet.id);
    if (openInEditor) openModal(snippet);
  }

  return (
    <Screen title="Import from terminal history" note="Read-only: your history files are not changed" skipAnim={skipAnim} onBack={closeTerminalHistory}>
      {hasLines && (
        <div className="screen-search">
          <input type="text" className="field-input" aria-label="Filter commands" placeholder="Filter" autoComplete="off" spellCheck={false} value={query} onChange={(e) => setQuery(e.target.value)} />
        </div>
      )}
      <div className="screen-body import-list">
        {error !== null && <CantRead what="the terminal history" text={error} onRetry={read} />}
        {error === null && lines?.length === 0 && (
          <EmptyState icon={<SquareTerminal size={26} />} title="No terminal history found" text="PowerShell and Git Bash keep a list of the commands you type. On this computer both lists are missing or empty." />
        )}
        {hasLines && visible.length === 0 && (
          <EmptyState icon={<Search size={26} />} title={`No commands match “${query.trim()}”`} text="Try a shorter part of the command.">
            <button type="button" className="btn btn-outline" onClick={() => setQuery('')}><X /><span>Clear filter</span></button>
          </EmptyState>
        )}
        {hasLines && visible.map((l) => (
          <label className={selected.has(l.key) ? 'import-row selected' : 'import-row'} key={l.key}>
            <input type="checkbox" checked={selected.has(l.key)} onChange={() => toggle(l.key)} />
            <span className="import-command mono cut" data-tip-cut="">{commandLine(l.text)}</span>
            <span className="field-hint">{l.label}</span>
          </label>
        ))}
      </div>
      {hasLines && texts.length > 1 && !problem && <p className="import-note cut" data-tip-cut="">{stepsNote(texts)}</p>}
      {hasLines && (
        <div className="screen-footer">
          <input type="text" className="field-input" aria-label="Snippet name" placeholder="Name of the new snippet, optional" autoComplete="off" value={name} onChange={(e) => setName(e.target.value)} />
          <button type="button" className="btn" disabled={selected.size === 0} onClick={() => void saveOnce(() => createSnippet(true))}>Create and edit…</button>
          <button type="button" className="btn btn-primary" disabled={selected.size === 0} onClick={() => void saveOnce(() => createSnippet(false))}>{texts.length > 1 ? `Create 1 snippet with ${texts.length} steps` : 'Create snippet'}</button>
        </div>
      )}
    </Screen>
  );
}
