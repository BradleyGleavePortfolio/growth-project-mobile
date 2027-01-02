/**
 * USUAL-AGAIN: Undo of what one tap has just logged. A food the server answered is removed there. One that waits on this phone
 * leaves its queue and is never sent; one the queue has sent meanwhile is found in its day by its save key and removed there.
 */
import { logApi } from '../../services/api';
import { dropQueued, readQueue, withoutFlush } from '../../services/foodLogQueue';
import { sessionGeneration } from '../../services/sessionFence';
import { useClientStore } from '../../store/clientStore';
import { countAnswered } from './answeredFood';
import type { DailyLogEntry } from './dailyEntry';

/** One food of a tap: its save key, and its entry where the server has answered. */
export interface LoggedFood { key: string; entryId?: string | null }

/** Those of these foods that still wait on this phone, taken out of its queue. A send on its way ends first. */
const takeFromQueue = (foods: LoggedFood[]) => withoutFlush(async () => {
  const waiting = new Set((await readQueue()).map((q) => q.id));
  const mine = foods.filter((f) => waiting.has(f.key));
  for (const f of mine) await dropQueued(f.key);
  return mine;
});

/** Takes the foods out of `date` again, on the page at once. Returns those that are still there. */
export async function undoLogged(foods: LoggedFood[], date: string): Promise<LoggedFood[]> {
  const session = sessionGeneration();
  const day = () => useClientStore.getState();
  const rows = new Map(foods.map((f) => [f.key, day().foodLogs.find((l) => l.id === f.entryId || l.clientUuid === f.key)]));
  rows.forEach((row) => { if (row) day().removeFoodLogLocally(row.id); });

  const noEntry = foods.filter((f) => !f.entryId);
  let left = foods.filter((f) => f.entryId);
  if (noEntry.length > 0) {
    const taken = await takeFromQueue(noEntry).catch((): LoggedFood[] => []);
    left = foods.filter((f) => !taken.includes(f));
  }
  const entries = left.some((f) => !f.entryId)
    ? await logApi.getDaily(date).then((res) => (res.data?.entries ?? []) as DailyLogEntry[], () => null) : [];
  const answers = await Promise.allSettled(left.map(async (f) => {
    if (!f.entryId && !entries) throw new Error('the day could not be read');
    const id = f.entryId ?? entries?.find((e) => e.client_uuid === f.key)?.id;
    if (id) {
      await logApi.deleteEntry(id).catch((err: { response?: { status?: number } }) => { if (err?.response?.status !== 404) throw err; });
      if (sessionGeneration() === session) day().removeFoodLogLocally(id);
    }
    if (!f.entryId) await dropQueued(f.key); // the copy this phone keeps of a food it has sent
  }));
  // An answer that comes after a sign-out counts for nobody.
  if (sessionGeneration() !== session) return [];
  const still = left.filter((_f, i) => answers[i].status === 'rejected');
  countAnswered(still.map((f) => { const row = rows.get(f.key); return row ? { ...row, offline: undefined } : null; }));
  return still;
}
