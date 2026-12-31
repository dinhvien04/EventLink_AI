// In-memory, short-lived, one-click handoff. No costs, consent flags or chat in URLs.
type Draft = {
  eventId: string;
  tickets: number | null;
  travel: number | null;
  food: number | null;
  budget?: number;
};
let next: { value: Draft; expires: number } | undefined;
export function prepareDraft(value: Draft) {
  next = { value, expires: Date.now() + 60000 };
}
export function discardDraft() {
  next = undefined;
}
export function takeDraft(id: string) {
  const draft = next;
  next = undefined;
  return draft && draft.expires > Date.now() && draft.value.eventId === id
    ? draft.value
    : null;
}
