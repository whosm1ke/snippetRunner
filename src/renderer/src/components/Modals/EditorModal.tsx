// EditorModal.tsx — adding and editing a snippet: a sheet over the whole
// window, with the sections of editorFormSections.tsx on the rail.
//
// Built on react-hook-form + zodResolver. What the fields mean — the form's
// shape, its limits and error messages, and the conversion from and to a
// Snippet — is in editorForm.ts, which can be tested without a UI. What stays
// here is what depends on the rest of the library at save time: whether the
// "run first"/"run next" links would close a loop.
import { useEffect, useRef, useState } from 'react';
import { FormProvider, useForm, useWatch, type SubmitHandler } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { ArrowLeft, BookMarked } from 'lucide-react';
import type { Snippet } from '@shared/types';
import { forgetOutput } from '../../lib/snippetCommands';
import { newId, runnableTextOf } from '../../lib/utils';
import { showSnippet } from '../../lib/listView';
import { showToast } from '../../lib/toast';
import { DiscardChangesDialog } from '../shared/ConfirmDialog';
import { Dialog } from '../shared/Dialog';
import { IconButton } from '../shared/IconButton';
import { changeSnippets } from '../shared/saveSnippets';
import { useSaveOnce } from '../shared/useSaveOnce';
import { useEditorStore, closeModal, closeEditorNow, keepEditing, editorGuard } from '../../store/useEditorStore';
import { state } from '../../../modules/state';
import { FormSchema, emptyForm, formFromSnippet, ownChainLoop, snippetFieldsFrom, type FormValues } from './editorForm';
import { FOLDED_SECTIONS, unsavedText, type FoldedSection } from './editorFormSummary';
import { ChainSection, ChecksSection, CommandSection, ExtrasSection, NameSection, RunSection, ScheduleSection, ServerSection } from './editorFormSections';

/** The tag the list is filtered by, spelled as in the snippets. */
const shownTag = () => state.snippets.find((s) => s.tag.toLowerCase() === state.activeTag)?.tag;

const shorten = (name: string) => (name.length > 40 ? `${name.slice(0, 39)}…` : name);

/** The form itself. Mounted only while the editor is open and keyed by snippet, so every field starts from the snippet it's for. */
function EditorForm({ editingId }: { editingId: string | null }) {
  const { confirmDiscard, focus } = useEditorStore();
  const snippets = state.snippets as Snippet[];
  const editingSnippet = editingId ? snippets.find((s) => s.id === editingId) ?? null : null;
  const others = snippets.filter((s) => s.id !== editingId);

  const [start] = useState<FormValues>(() => (editingSnippet ? formFromSnippet(editingSnippet, others) : emptyForm(shownTag())));
  const form = useForm<FormValues>({ resolver: zodResolver(FormSchema), defaultValues: start, shouldFocusError: false });
  const { control, getValues, handleSubmit, setError } = form;
  const shell = useWatch({ control, name: 'shell' });
  const saveOnce = useSaveOnce();

  const [openSections, setOpenSections] = useState<FoldedSection[]>([]);
  const fold = (section: FoldedSection) => ({
    open: openSections.includes(section),
    onToggle: () => setOpenSections((open) => (open.includes(section) ? open.filter((s) => s !== section) : [...open, section])),
  });

  // Compared on demand rather than through formState.isDirty: subscribing to
  // that would redraw this whole form on every keystroke.
  useEffect(() => editorGuard.watch(() => JSON.stringify(getValues()) !== JSON.stringify(start)), [getValues, start]);

  const onValid: SubmitHandler<FormValues> = (data) => {
    // Not the `snippets` this was last drawn with — see changeSnippets().
    const snippets = state.snippets as Snippet[];
    const existing = editingId ? snippets.find((s) => s.id === editingId) ?? null : null;
    const id = editingId ?? newId('snip');
    const fields = snippetFieldsFrom(data, existing);
    const { name, runAfterThis, runBefore } = fields;

    // A new snippet is checked too: picking the same one to run before and
    // after it is already a loop.
    const loop = ownChainLoop([...snippets.filter((s) => s.id !== id), { id, runAfterThis, runBefore }], id);
    if (loop) {
      const names = loop.map((step) => shorten(step === id ? name : snippets.find((s) => s.id === step)?.name || step));
      const field = loop[0] === id ? 'runAfterId' : 'runBeforeId';
      setError(field, { message: `This would run in an endless loop: ${names.join(' → ')}. Choose another snippet or clear this field.` });
      onInvalid({ [field]: true });
      return;
    }

    return saveOnce(async () => {
      await changeSnippets((list) =>
        existing
          ? list.map((s) => (s.id === editingId ? { ...s, ...fields } : s))
          : [...list, { id, ...fields, pinned: false, runCount: 0, lastRunAt: null, externalSource: null }]
      );
      if (existing && runnableTextOf(existing) !== runnableTextOf({ ...existing, ...fields })) forgetOutput(existing.id); // what is under the row is of another command now
      // A library sync can remove the snippet while it's open in here.
      if (editingId && !existing) showToast(`“${name}” had been removed meanwhile, so it was saved as a new snippet`);
      else showToast(`Saved “${name}”`, 'success');
      closeEditorNow();
      if (!existing) showSnippet(id);
    });
  };

  // After a refused save the cursor goes to the first field with an error, as
  // soon as the errors are drawn. Not left to react-hook-form, which knows
  // only plain inputs — not the tag, a picker or the error of a row list.
  const focusError = useRef(false);
  const bodyRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const field = focusError.current && bodyRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]');
    if (!field) return;
    focusError.current = false;
    field.focus();
  });

  function onInvalid(errors: object) {
    const wrong = (Object.keys(FOLDED_SECTIONS) as FoldedSection[]).filter((section) => FOLDED_SECTIONS[section].some((field) => field in errors));
    setOpenSections((open) => [...new Set([...open, ...wrong])]);
    focusError.current = true;
  }

  return (
    <>
      <Dialog labelledBy="modalTitle" className="sheet" initialFocus={focus === 'folder' ? '#newCwd' : '#newName'} returnToSearch onRequestClose={closeModal}>
        <header className="screen-header">
          <IconButton label="Back" onClick={closeModal}><ArrowLeft /></IconButton>
          <div className="screen-header-title">
            <h2 id="modalTitle">{editingId ? 'Edit snippet' : 'New snippet'}</h2>
            {editingSnippet && <span className="field-hint" data-tip-cut="">{editingSnippet.name}</span>}
          </div>
        </header>
        <div className="screen-body editor-form" ref={bodyRef}>
          {editingSnippet?.externalSource && (
            <p className="editor-library-note"><BookMarked />A shared snippet: the next sync replaces what you change here. To keep your own version, duplicate the snippet and edit the copy.</p>
          )}
          <FormProvider {...form}>
            <NameSection tags={Array.from(new Set(snippets.map((s) => s.tag))).sort()} />
            <CommandSection />
            {shell === 'ssh' && <ServerSection />}
            <RunSection isNew={!editingSnippet} />
            <ChecksSection fold={fold('checks')} />
            <ChainSection fold={fold('chain')} others={others} />
            <ScheduleSection fold={fold('schedule')} saved={editingSnippet?.schedule ?? null} />
            <ExtrasSection fold={fold('extras')} />
          </FormProvider>
        </div>
        <footer className="screen-footer">
          <button type="button" id="cancelAddBtn" className="btn" onClick={closeModal}>Cancel</button>
          <button type="button" id="saveAddBtn" className="btn btn-primary" onClick={handleSubmit(onValid, onInvalid)}>{editingId ? 'Save changes' : 'Save snippet'}</button>
        </footer>
      </Dialog>
      {confirmDiscard && <DiscardChangesDialog text={unsavedText(start, getValues())} onDiscard={closeEditorNow} onKeep={keepEditing} />}
    </>
  );
}

export function EditorModal() {
  const { open, editingId } = useEditorStore();
  return open ? <EditorForm key={editingId ?? 'new'} editingId={editingId} /> : null;
}
