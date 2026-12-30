/**
 * WEIGH-IN-FIX-M: Progress holds the removal of a weigh-in back for Undo until it is left. A page that opens over it reads
 * before Progress hears of that, so Timeline and the report ask here first: the removal goes out and is answered, then they read.
 */
const held = new Set<() => void>();
let under: Promise<unknown> = Promise.resolve();

/** From Progress: sends what it holds back, if anything. Ends with the function that is returned. */
export function holdsRemovals(send: () => void): () => void {
  held.add(send);
  return () => { held.delete(send); };
}
/** From Progress: a removal on its way. */
export function removalSent(work: Promise<unknown>): void {
  under = Promise.allSettled([under, work]);
}
/** Ends when no removal is on its way any more. One that is held back stays held. */
export const removalsSent = () => under;
/** Ends when no removal is held back or on its way any more, whatever its answer was. */
export async function removalsFirst(): Promise<void> {
  held.forEach((send) => send());
  await under;
}
