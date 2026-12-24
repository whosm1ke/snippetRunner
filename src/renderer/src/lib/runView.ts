// runView.ts — draws a snippet's latest run (state.runs) into its card.
// Imperative on purpose, like processEngine.ts: the output panel is a
// console, not UI state. The card on screen is looked up at the moment of
// drawing, never remembered, because a search or tag filter can remove it
// and bring back a new one while the command is still running; Card.tsx
// calls syncCardRunUI() on every render, which is what fills a returning
// card in again.
import { iconSvg } from './icons';
import { prettyMaybeJson } from './prettyJson';
import type { OutputBlock, RunRecord, RunSection } from './runRecord';
import { state } from '../../modules/state';

const drawn = new WeakMap<HTMLElement, { record: RunRecord; version: number }>();

function el(className: string, text?: string): HTMLElement {
  const node = document.createElement('div');
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function withIcon(className: string, icon: string, text: string): HTMLElement {
  const node = el(className);
  node.innerHTML = iconSvg(icon);
  const span = document.createElement('span');
  span.textContent = text;
  node.appendChild(span);
  return node;
}

function outputNodes(stdout: string, stderr: string): HTMLElement[] {
  const nodes: HTMLElement[] = [];
  if (stdout) nodes.push(el('stdout', prettyMaybeJson(stdout)));
  if (stderr) nodes.push(el('stderr', stderr));
  return nodes.length ? nodes : [el('stdout', '(no output)')];
}

function blockNode(block: OutputBlock): HTMLElement {
  switch (block.kind) {
    case 'stdout':
      return el('stdout', prettyMaybeJson(block.text));
    case 'stderr':
      return el('stderr', block.text);
    case 'debug':
      return el('debug-info', block.text);
    case 'steps-skipped':
      return el('step-block step-block-skipped', block.text);
    case 'assertion':
      return withIcon(`assertion-line ${block.pass ? 'pass' : 'fail'}`, block.pass ? 'check' : 'warning', block.text);
    case 'step': {
      const node = el('step-block');
      const title = el('step-block-title');
      const dot = document.createElement('span');
      dot.className = `status-dot ${block.code === 0 ? 'ok' : 'error'}`;
      title.append(dot, `Step ${block.number} — exit ${block.code}`);
      node.append(title, ...outputNodes(block.stdout, block.stderr));
      return node;
    }
    default:
      return el('', block.text);
  }
}

function sectionNode(section: RunSection): HTMLElement {
  const node = el('chain-section');
  const header = el('chain-section-header');
  const dot = document.createElement('span');
  dot.className = `status-dot ${section.status}`;
  header.appendChild(dot);
  if (section.role) {
    const badge = document.createElement('span');
    badge.className = `chain-role-badge chain-role-${section.role}`;
    badge.textContent = section.role;
    header.appendChild(badge);
  }
  const name = document.createElement('span');
  name.className = 'chain-section-name';
  name.textContent = `${section.icon} ${section.name}`;
  header.appendChild(name);
  const body = el('chain-section-body');
  body.append(...section.blocks.map(blockNode));
  node.append(header, body);
  return node;
}

function diffNodes(snippetId: string, record: RunRecord): HTMLElement[] {
  const diff = record.diff!;
  const button = document.createElement('button');
  button.className = 'diff-toggle';
  button.innerHTML = `${iconSvg('diff')}<span>Diff vs last run</span>`;
  button.addEventListener('click', (e) => {
    e.stopPropagation();
    diff.open = !diff.open;
    drawRun(snippetId, record);
  });
  const body = el('diff-body');
  body.hidden = !diff.open;
  if (diff.lines.length === 0) body.appendChild(el('', '(no differences)'));
  for (const line of diff.lines) body.appendChild(el(line.added ? 'diff-line-added' : 'diff-line-removed', `${line.added ? '+' : '-'} ${line.text}`));
  if (diff.partial) body.appendChild(el('', 'Long output: only its beginning is kept in history, so only that part is compared.'));
  return [button, body];
}

function drawBody(body: HTMLElement, snippetId: string, record: RunRecord): void {
  const last = drawn.get(body);
  // `shows` tells apart this module's output from a background process's (processEngine.ts) in the same panel.
  if (body.dataset.shows === 'run' && last?.record === record && last.version === record.version) return;
  const scrollTop = last?.record === record ? body.scrollTop : 0;
  const nodes = record.sections.flatMap((s) => (record.sectioned ? [sectionNode(s)] : s.blocks.map(blockNode)));
  if (record.diff) nodes.push(...diffNodes(snippetId, record));
  body.replaceChildren(...nodes);
  body.scrollTop = scrollTop;
  body.dataset.shows = 'run';
  drawn.set(body, { record, version: record.version });
}

/** Makes `card` show the state of its snippet's latest run. Cheap when nothing changed. */
export function syncCardRunUI(card: HTMLElement | null, snippetId: string): void {
  const output = card?.querySelector<HTMLElement>('.card-output');
  if (!card || !output) return;
  const record = state.runs[snippetId];
  output.hidden = !record || record.closed;
  card.querySelector('.card-run-btn')?.classList.toggle('running', Boolean(record?.running));
  if (!record) return;
  output.querySelector('.status-dot')!.className = `status-dot ${record.status}`;
  output.querySelector('.status-text')!.textContent = record.statusText;
  output.querySelector<HTMLElement>('.copy-output-btn')!.hidden = !record.copyText;
  drawBody(output.querySelector<HTMLElement>('.card-output-body')!, snippetId, record);
}

/** Call after changing `record`: redraws the snippet's card, if there is one on screen and the record is still its latest run. */
export function drawRun(snippetId: string, record: RunRecord): void {
  record.version++;
  if (state.runs[snippetId] !== record) return;
  syncCardRunUI(document.querySelector<HTMLElement>(`.card[data-snippet-id="${CSS.escape(snippetId)}"]`), snippetId);
}
