// paramForms.ts — which cards have their "fill in the values" form open, and
// what has been typed so far. Kept outside Card.tsx because a card is
// removed from the page whenever a search or tag filter hides it, and the
// half-filled form has to be there again when it returns. The names to ask
// for are not stored: Card.tsx reads them from the snippet each time, so an
// edit made while the form is open changes the form too.
import { bumpSnippetsVersion } from '../store/useSnippetsVersion';

interface OpenForm {
  values: Record<string, string>;
  /** Set when the form was just asked for — the next render focuses its first field, once. Merely coming back into view must not take the focus from the search box. */
  focus: boolean;
}

const forms = new Map<string, OpenForm>();

export function paramFormOf(snippetId: string): OpenForm | null {
  return forms.get(snippetId) ?? null;
}

/** Opens the form, or brings the focus back to it if it is open already. */
export function openParamForm(snippetId: string): void {
  closeUntouchedForms(snippetId);
  forms.set(snippetId, { values: forms.get(snippetId)?.values ?? {}, focus: true });
  bumpSnippetsVersion();
}

/** The user went on to snippet `exceptId`. A question nobody began to answer goes away: left open, two forms with the same field stood on the screen, and a value could go into the wrong one. */
export function closeUntouchedForms(exceptId: string | undefined): void {
  const untouched = [...forms].filter(([id, form]) => id !== exceptId && Object.keys(form.values).length === 0);
  untouched.forEach(([id]) => forms.delete(id));
  if (untouched.length > 0) bumpSnippetsVersion();
}

export function closeParamForm(snippetId: string): void {
  if (forms.delete(snippetId)) bumpSnippetsVersion();
}
