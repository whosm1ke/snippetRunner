// TemplateModal.tsx — "Generate variants": turns one snippet with a
// {{placeholder}} into several ready ones, one for each value typed in. Any
// other placeholder stays and is still asked for before a run.
import { useEffect, useRef, useState } from 'react';
import type { Snippet } from '@shared/types';
import { showToast } from '../../lib/toast';
import { DiscardChangesDialog } from '../shared/ConfirmDialog';
import { Dialog } from '../shared/Dialog';
import { FieldError } from '../shared/FieldError';
import { snippetPlaceholders } from '@shared/placeholders';
import { ThemedSelect } from '../shared/ThemedSelect';
import { useTemplateStore, closeTemplateGenerator, closeTemplateNow, keepEditingTemplate, templateGuard } from '../../store/useTemplateStore';
import { changeSnippets } from '../shared/saveSnippets';
import { useSaveOnce } from '../shared/useSaveOnce';
import { createVariants, parseValues, variantsProblem } from './templateVariants';

const count = (n: number) => `${n} snippet${n === 1 ? '' : 's'}`;

/** The form itself. Mounted only while the dialog is open, so nothing typed for one snippet can leak into the next one's variants. */
function TemplateForm({ snippet }: { snippet: Snippet }) {
  const { confirmDiscard } = useTemplateStore();
  const placeholders = snippetPlaceholders(snippet);
  const [placeholderName, setPlaceholderName] = useState(placeholders[0] ?? '');
  const [valuesText, setValuesText] = useState('');
  const [namePattern, setNamePattern] = useState('');
  const [refused, setRefused] = useState(false); // Generate was pressed with no values
  const valuesRef = useRef<HTMLTextAreaElement>(null);
  const saveOnce = useSaveOnce();

  const typed = Boolean(valuesText.trim() || namePattern.trim());
  useEffect(() => templateGuard.watch(() => typed), [typed]);

  const values = parseValues(valuesText);
  const noValues = refused && values.length === 0;
  const problem = variantsProblem(createVariants(snippet, placeholderName, values, namePattern));

  async function generate() {
    if (values.length === 0) {
      setRefused(true);
      valuesRef.current?.focus();
      return;
    }
    if (problem) return; // already shown under the fields
    const created = createVariants(snippet, placeholderName, values, namePattern);
    await changeSnippets((list) => [...list, ...created]);
    showToast(`Created ${count(created.length)} from “${snippet.name}”`, 'success');
    closeTemplateNow();
  }

  return (
    <>
      <Dialog labelledBy="templateTitle" className="modal modal-details" initialFocus="#templateValues" onRequestClose={closeTemplateGenerator}>
        <div className="modal-title-row">
          <h2 id="templateTitle">Generate variants</h2>
          <span className="field-hint cut" data-tip-cut="">from “{snippet.name}”</span>
        </div>
        {placeholders.length === 0 ? (
          <p>This snippet has no {'{{name}}'} in it, so there is nothing to vary.</p>
        ) : (
          <div className="form-fields">
            <div>
              <label className="field-label" htmlFor="templatePlaceholder">Value that changes</label>
              <ThemedSelect id="templatePlaceholder" value={placeholderName} options={placeholders.map((p) => ({ value: p, label: p }))} onChange={setPlaceholderName} />
            </div>
            <div>
              <label className="field-label" htmlFor="templateValues">One value per line</label>
              <textarea
                ref={valuesRef}
                id="templateValues"
                className="field-input mono"
                rows={4}
                placeholder={'server1.example.com\nserver2.example.com\nserver3.example.com'}
                aria-invalid={noValues || undefined}
                aria-describedby={noValues ? 'templateValues-error' : undefined}
                value={valuesText}
                onChange={(e) => setValuesText(e.target.value)}
              />
              <FieldError id="templateValues" message={noValues ? 'Type at least one value' : null} />
            </div>
            <div>
              <label className="field-label" htmlFor="templateNamePattern">Name of each new snippet</label>
              <input
                type="text"
                id="templateNamePattern"
                className="field-input"
                placeholder={`${snippet.name} ({{value}})`}
                aria-invalid={problem ? true : undefined}
                aria-describedby={problem ? 'template-error' : undefined}
                autoComplete="off"
                value={namePattern}
                onChange={(e) => setNamePattern(e.target.value)}
              />
              <FieldError id="template" message={problem} />
            </div>
            {placeholders.length > 1 && <p className="field-hint">Other values stay as they are and are still asked for.</p>}
          </div>
        )}
        <div className="modal-actions">
          <span className="modal-status">{values.length > 0 && !problem && `${count(values.length)} will be created`}</span>
          <button type="button" className="btn" onClick={closeTemplateGenerator}>Cancel</button>
          <button type="button" className="btn btn-primary" onClick={() => saveOnce(generate)} disabled={placeholders.length === 0}>Generate</button>
        </div>
      </Dialog>
      {confirmDiscard && <DiscardChangesDialog text="The values you typed have not been turned into snippets yet." onDiscard={closeTemplateNow} onKeep={keepEditingTemplate} />}
    </>
  );
}

export function TemplateModal() {
  const { snippet } = useTemplateStore();
  return snippet ? <TemplateForm key={snippet.id} snippet={snippet} /> : null;
}
