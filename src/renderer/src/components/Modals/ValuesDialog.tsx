// ValuesDialog.tsx — "Values for this run": asks once, before a batch, group
// or pipeline starts, for every {{placeholder}} in it.
import { useEscapeLayer } from '../../hooks/useEscapeLayer';
import { ParamForm } from '../Card/ParamForm';
import { Dialog } from '../shared/Dialog';

interface ValuesDialogProps {
  /** What is about to run. */
  title: string;
  names: string[];
  usedBy: Record<string, string[]>;
  onRun: (values: Record<string, string>) => void;
  onCancel: () => void;
}

export function ValuesDialog({ title, names, usedBy, onRun, onCancel }: ValuesDialogProps) {
  useEscapeLayer(true, onCancel);
  return (
    <Dialog labelledBy="runValuesTitle" onRequestClose={onCancel}>
      <div className="modal-title-row">
        <h2 id="runValuesTitle">Values for this run</h2>
        <span className="field-hint cut" data-tip-cut="">{title}</span>
      </div>
      <ParamForm names={names} usedBy={usedBy} onCancel={onCancel} onRun={onRun} />
    </Dialog>
  );
}
