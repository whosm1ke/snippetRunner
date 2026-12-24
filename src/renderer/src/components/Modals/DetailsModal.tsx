// DetailsModal.tsx — everything about one snippet that its row doesn't show:
// how it is set up, what runs before and after it (in both directions), which
// groups and pipelines use it, its schedule, how often it ran and its ID. The
// place that answers "what breaks if I delete this?".
import { useEffect, useState, type ReactNode } from 'react';
import { Copy, Layers, Link2, Waypoints } from 'lucide-react';
import type { Snippet, Group, Pipeline } from '@shared/types';
import { SHELL_LABELS, timeAgo, timeUntil } from '../../lib/utils';
import { lastRunOf } from '../../lib/lastRuns';
import { computeNextRun, scheduleDescription } from '../../lib/scheduleOverview';
import { useDetailsStore, closeDetails, hideDetailsForNavigation } from '../../store/useDetailsStore';
import { state } from '../../../modules/state';
import { openModal } from '../../store/useEditorStore';
import { groupsForSnippet, openGroupEditor } from '../../store/useGroupsStore';
import { openPipelineEditorByIdFrom } from '../../store/usePipelinesStore';
import { useSnippetsVersion } from '../../store/useSnippetsVersion';
import { closeAllScreens } from '../../lib/screens';
import { showToast } from '../../lib/toast';
import { DetailsRow as Row } from '../shared/DetailsRow';
import { Dialog } from '../shared/Dialog';
import { IconButton } from '../shared/IconButton';

function Link({ icon, name, tip, onClick }: { icon: ReactNode; name: string; tip?: string; onClick: () => void }) {
  return (
    <button type="button" className="details-link-btn" data-tip={tip || undefined} onClick={onClick}>
      {icon}
      <span className="cut" data-tip-cut="">{name}</span>
    </button>
  );
}

function scheduleText(snippet: Snippet): string {
  const { schedule } = snippet;
  if (!schedule?.enabled) return 'Off';
  const next = computeNextRun(schedule);
  const text = scheduleDescription(schedule);
  return `${text.charAt(0).toUpperCase()}${text.slice(1)}${next ? `, next ${timeUntil(next)}` : ''}`;
}

function runsText(snippet: Snippet): string {
  if (!snippet.runCount) return 'Not run yet';
  const short = state.runs[snippet.id]?.short ?? lastRunOf(snippet)?.short;
  return [String(snippet.runCount), snippet.lastRunAt && `last one ${timeAgo(snippet.lastRunAt)}`, short].filter(Boolean).join(', ');
}

function DetailsView({ snippet }: { snippet: Snippet }) {
  // Fetched each time: unlike groups, pipelines aren't kept in memory. Null
  // means the file could not be read, which must not look like "none".
  const [pipelines, setPipelines] = useState<Pipeline[] | null | undefined>(undefined);
  useEffect(() => {
    let cancelled = false;
    window.electronAPI.getPipelines().then(
      (p) => { if (!cancelled) setPipelines(p); },
      (err) => {
        console.error('Reading pipelines failed:', err);
        if (!cancelled) setPipelines(null);
      }
    );
    return () => { cancelled = true; };
  }, []);

  const snippets = state.snippets as Snippet[];
  const before = snippets.filter((s) => s.id === snippet.runBefore);
  const after = snippets.filter((s) => s.id === snippet.runAfterThis);
  const runThisNext = snippets.filter((s) => s.runAfterThis === snippet.id);
  const runThisFirst = snippets.filter((s) => s.runBefore === snippet.id);
  const groups = groupsForSnippet(snippet.id);
  const memberOf = pipelines?.filter((p) => p.nodes.some((n) => n.snippetId === snippet.id));
  const { env, expect, schedule, steps } = snippet;

  const snippetLinks = (list: Snippet[]) =>
    list.length === 0
      ? 'Nothing'
      : list.map((s) => (
          <Link
            key={s.id}
            icon={<Link2 />}
            name={s.name}
            onClick={() => {
              hideDetailsForNavigation(snippet.id); // it comes back when the editor closes
              openModal(s);
            }}
          />
        ));
  const pipelineLinks = () => {
    if (!memberOf) return pipelines === null ? 'Can’t read the pipelines right now' : '';
    return memberOf.length === 0 ? 'None' : memberOf.map((p) => <Link key={p.id} icon={<Waypoints />} name={p.name || '(untitled pipeline)'} tip={p.description} onClick={() => openPipeline(p)} />);
  };
  const openGroup = (group: Group) => {
    hideDetailsForNavigation(snippet.id);
    openGroupEditor(group);
  };
  const openPipeline = (pipeline: Pipeline) => {
    // Closed for good, not hidden for the next editor that closes: the way
    // back is the `returnTo` below. Hidden, Details popped up over the
    // canvas as soon as a step's own snippet editor was closed.
    closeDetails();
    closeAllScreens();
    void openPipelineEditorByIdFrom(pipeline.id, { screen: 'details', snippetId: snippet.id });
  };

  return (
    <Dialog labelledBy="detailsTitle" className="modal modal-framed modal-details" onRequestClose={closeDetails}>
      <div className="modal-title-row">
        <h2 id="detailsTitle" className="cut" data-tip-cut="">{[snippet.icon, snippet.name].filter(Boolean).join(' ')}</h2>
        <span className="field-hint cut" data-tip-cut="">{snippet.tag} · {SHELL_LABELS[snippet.shell] || snippet.shell}</span>
      </div>
      <div className="modal-scroll details-body">
        {snippet.cwd && <Row label="Working directory"><span className="mono">{snippet.cwd}</span></Row>}
        {snippet.elevated && <Row label="Runs as">Administrator, Windows asks for permission on every run</Row>}
        {steps && steps.length > 0 && <Row label="Steps">{steps.length}, {snippet.stopOnStepError ? 'stops if one fails' : 'all of them run even if one fails'}</Row>}
        {env && env.length > 0 && <Row label="Environment variables"><span className="mono">{env.map((e) => e.key).join(', ')}</span></Row>}
        {snippet.stdin && <Row label="Input">Text is sent to the command as it runs</Row>}
        {expect && <Row label="Checks">{[expect.exitCode !== null && `exit code ${expect.exitCode}`, expect.outputContains && `output contains “${expect.outputContains}”`].filter(Boolean).join(', ')}</Row>}
        <Row label="Runs before it">{snippetLinks(before)}</Row>
        <Row label="Runs after it">{snippetLinks(after)}</Row>
        {runThisNext.length > 0 && <Row label="Runs this one next">{snippetLinks(runThisNext)}</Row>}
        {runThisFirst.length > 0 && <Row label="Runs this one first">{snippetLinks(runThisFirst)}</Row>}
        <Row label="In groups">{groups.length === 0 ? 'None' : groups.map((g) => <Link key={g.id} icon={<Layers />} name={g.name || '(untitled group)'} tip={g.description} onClick={() => openGroup(g)} />)}</Row>
        <Row label="In pipelines">{pipelineLinks()}</Row>
        <Row label="Schedule">{scheduleText(snippet)}</Row>
        {schedule?.enabled && schedule.lastRunAt && <Row label="Last scheduled run">{timeAgo(schedule.lastRunAt)}</Row>}
        <Row label="Runs">{runsText(snippet)}</Row>
        <Row label="Pinned">{snippet.pinned ? 'Yes' : 'No'}</Row>
        <Row label="Snippet ID">
          <span className="details-id">
            <span className="mono">{snippet.id}</span>
            <IconButton label="Copy ID" hint="Copy ID, to run it over HTTP" onClick={async () => { await window.electronAPI.copyText(snippet.id); showToast('Snippet ID copied', 'success'); }}><Copy /></IconButton>
          </span>
        </Row>
      </div>
      <div className="modal-actions">
        <button type="button" className="btn btn-primary" onClick={closeDetails}>Close</button>
      </div>
    </Dialog>
  );
}

export function DetailsModal() {
  useSnippetsVersion(); // redraws when a scheduled run changes the stats shown here
  const opened = useDetailsStore().snippet;
  if (!opened) return null;
  return <DetailsView key={opened.id} snippet={(state.snippets as Snippet[]).find((s) => s.id === opened.id) ?? opened} />;
}
