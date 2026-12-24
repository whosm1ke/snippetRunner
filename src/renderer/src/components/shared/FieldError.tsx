// FieldError.tsx — the message under a form field that says why it can't be
// saved. The field points back at it with aria-describedby={`${id}-error`}.
export function FieldError({ id, message }: { id: string; message: string | null | undefined }) {
  return message ? <span className="field-error" id={`${id}-error`}>{message}</span> : null;
}
