// tooLong.ts — the one wording for "this won't fit": how long the text is and
// how long it may be, so the user knows how much has to go.
export function tooLongMessage(value: string, limit: number): string | null {
  return value.length > limit ? `Too long: ${value.length} characters, the limit is ${limit}` : null;
}
