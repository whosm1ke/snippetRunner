// ScheduleModal.tsx — the Schedule screen: every snippet, pipeline and group
// that runs by itself, soonest first (lib/scheduleOverview.ts works out
// when). Schedules are set in each one's own editor; this leads there.
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Clock, Pencil, Play } from 'lucide-react';
import type { Snippet, Pipeline, Group } from '@shared/types';
import { EmptyState } from '../shared/EmptyState';
import { StateIcon } from '../shared/StateIcon';
import { nextMoment } from '../../lib/dayTime';
import { errorText } from '../../lib/errors';
import { quickRunSnippet } from '../../lib/quickRun';
import { useScreenOpenAnimation } from '../../lib/screenAnimation';
import { closeAllScreens } from '../../lib/screens';
import { scheduledRows, type ScheduledRow } from '../../lib/scheduleOverview';
import { loadSnippets } from '../../lib/snippetsStore';
import { openModal } from '../../store/useEditorStore';
import { openGroupEditor } from '../../store/useGroupsStore';
import { openPipelineEditorByIdFrom } from '../../store/usePipelinesStore';
import { useScheduleOverviewStore, closeScheduleOverview } from '../../store/useScheduleStore';
import { bumpSnippetsVersion, useSnippetsVersion } from '../../store/useSnippetsVersion';
import { state } from '../../../modules/state';
import { CantRead } from './CantRead';
import { Screen } from './Screen';
import { runGroup } from './runGroup';

type Tab = 'snippets' | 'pipelines' | 'groups';

const HOW_TO: Record<Tab, string> = {
  snippets: 'Open a snippet, choose Edit and turn on its schedule.',
  pipelines: 'Edit a pipeline, choose Schedule and turn it on.',
  groups: 'Edit a group and turn on its schedule.',
};

interface Scheduled {
  id: string;
  name: string;
  icon?: string | null;
}

interface RowsProps<T> {
  rows: ScheduledRow<T>[];
  onRun?: (item: T) => void;
  onEdit: (item: T) => void;
}

function Rows<T extends Scheduled>({ rows, onRun, onEdit }: RowsProps<T>) {
  return rows.map(({ item, nextRun, description }, i) => {
    const name = item.name || '(untitled)';
    return (
      <div key={item.id} className={['rail-row', i === 0 && 'rail-first', i === rows.length - 1 && 'rail-last'].filter(Boolean).join(' ')} role="group" aria-label={name}>
        <div className="rail-node schedule-clock">{nextRun ? <Clock /> : <StateIcon state="warning" />}</div>
        <div className="rail-main two-line-row">
          <strong className={nextRun ? 'schedule-next cut' : 'schedule-next schedule-never cut'}>{nextRun ? nextMoment(nextRun) : 'never'}</strong>
          <div className="two-line-text">
            <div className="cut" data-tip-cut="">{item.icon && `${item.icon} `}{name}</div>
            <div className="schedule-when cut" data-tip-cut="">{description}</div>
          </div>
          {onRun && <button type="button" className="btn" onClick={() => onRun(item)}><Play fill="currentColor" stroke="none" /><span>Run now</span></button>}
          <button type="button" className="btn compact-btn" aria-label="Edit" data-tip="Edit" onClick={() => onEdit(item)}><Pencil /><span>Edit</span></button>
        </div>
      </div>
    );
  });
}

/** Pipelines are only read when a screen shows them, and a failed read of the groups at startup left an empty list — so both are read as this opens. */
function useSchedules(open: boolean) {
  const [pipelines, setPipelines] = useState<Pipeline[]>([]);
  const [problems, setProblems] = useState<Partial<Record<Tab, string>>>({});

  const load = useCallback(async () => {
    const attempt = async (tab: Tab, read: () => Promise<void>) => {
      let problem: string | undefined;
      try {
        await read();
      } catch (err) {
        console.error(`Reading ${tab} failed:`, err);
        problem = errorText(err);
      }
      setProblems((p) => ({ ...p, [tab]: problem }));
    };
    await Promise.all([
      attempt('pipelines', async () => setPipelines(await window.electronAPI.getPipelines())),
      attempt('groups', async () => { state.groups = await window.electronAPI.getGroups(); bumpSnippetsVersion(); }),
    ]);
  }, []);

  const [, redraw] = useState(0);
  useEffect(() => {
    if (!open) return;
    void load();
    const timer = setInterval(() => redraw((n) => n + 1), 30_000); // so "in 4 min" stays true
    const unsubscribe = window.electronAPI.onPipelinesChanged(setPipelines); // a scheduled run moves the next one on
    return () => { clearInterval(timer); unsubscribe(); };
  }, [open, load]);

  return { pipelines, problems, load };
}

export function ScheduleModal() {
  const { open } = useScheduleOverviewStore();
  useSnippetsVersion();
  const [tab, setTab] = useState<Tab>('snippets');
  const { pipelines, problems, load } = useSchedules(open);
  const skipAnim = useScreenOpenAnimation(open);
  if (!open) return null;

  function editPipeline(pipeline: Pipeline) {
    closeAllScreens(); // its editor is a screen too, and only one of them can be in view
    void openPipelineEditorByIdFrom(pipeline.id, { screen: 'schedule' });
  }

  const snippets = scheduledRows(state.snippets);
  const inPipelines = scheduledRows(pipelines);
  const groups = scheduledRows(state.groups);
  const total = snippets.length + inPipelines.length + groups.length;
  const tabs: Record<Tab, { label: string; count: number; problem?: string; list: ReactNode }> = {
    snippets: {
      label: 'Snippets', count: snippets.length, problem: state.snippetsStatus === 'failed' ? state.snippetsError : undefined,
      list: <Rows<Snippet> rows={snippets} onRun={(s) => void quickRunSnippet(s)} onEdit={openModal} />,
    },
    pipelines: { label: 'Pipelines', count: inPipelines.length, problem: problems.pipelines, list: <Rows<Pipeline> rows={inPipelines} onEdit={editPipeline} /> },
    groups: { label: 'Groups', count: groups.length, problem: problems.groups, list: <Rows<Group> rows={groups} onRun={runGroup} onEdit={openGroupEditor} /> },
  };
  const { count, problem, list } = tabs[tab];

  return (
    <Screen title="Schedule" note="Runs only while the app is open" skipAnim={skipAnim} onBack={closeScheduleOverview}>
      <div className="screen-tabs" role="group" aria-label="What is scheduled">
        {(Object.keys(tabs) as Tab[]).map((id) => (
          <button type="button" key={id} className={tab === id ? 'tag-chip active' : 'tag-chip'} aria-pressed={tab === id} onClick={() => setTab(id)}>
            {tabs[id].label} <span className="chip-count">{tabs[id].problem ? '–' : tabs[id].count}</span>
          </button>
        ))}
      </div>
      <div className="screen-body two-line-rows">
        {problem !== undefined && <CantRead what={`your ${tab}`} text={problem} onRetry={() => void (tab === 'snippets' ? loadSnippets() : load())} />}
        {problem === undefined && count === 0 && <EmptyState icon={<Clock size={26} />} title={total === 0 ? 'Nothing is scheduled' : `No ${tab} are scheduled`} text={HOW_TO[tab]} />}
        {problem === undefined && list}
      </div>
    </Screen>
  );
}
