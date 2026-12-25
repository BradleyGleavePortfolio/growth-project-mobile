/** BUILDER-ORDER-M: the order of a workout's rows, by planDraft's blocks: a whole superset, or one normal exercise. Nothing here changes a number. */
import { blocksIn } from '../../../screens/coach/client-plan/planDraft';

interface Row { clientId: string; superset_group_id: string | null }
/** One that is alone is a normal exercise: what it still holds of an old superset must not join it to new neighbours. */
const settled = <T extends Row>(rows: readonly T[]): T[] =>
  blocksIn(rows).flatMap((b) => (b.length > 1 || b[0].superset_group_id === null ? b : [{ ...b[0], superset_group_id: null }]));
/** The name of a block: the same whatever stands first in it. */
export const blockId = (block: readonly Row[]): string => block.map((r) => r.clientId).sort()[0];

/** The block of this row at another place among the blocks; the very same list when nothing moves. */
export function placeBlock<T extends Row>(rows: T[], clientId: string, to: number): T[] {
  const blocks = blocksIn(settled(rows));
  const from = blocks.findIndex((b) => b.some((r) => r.clientId === clientId));
  if (from < 0 || from === to || !blocks[to]) return rows;
  blocks.splice(to, 0, ...blocks.splice(from, 1));
  return blocks.flat();
}

/** These rows as one superset, in the order of the list, where the first of them stood; one that was in another leaves it, and that one is never split. */
export function linkRows<T extends Row>(rows: T[], ids: readonly string[], group: string): T[] {
  const linked = rows.filter((r) => ids.includes(r.clientId));
  if (linked.length < 2) return rows;
  if (group) return rows.map((r) => (ids.includes(r.clientId) ? { ...r, superset_group_id: group } : r));
  const over = rows.indexOf(linked[0]); // none of the rows over it is ticked
  const others = blocksIn(settled(settled(rows).filter((r) => !ids.includes(r.clientId))));
  let before = 0;
  const at = others.findIndex((b) => { const here = before >= over; before += b.length; return here; });
  others.splice(at < 0 ? others.length : at, 0, linked.map((r) => ({ ...r, superset_group_id: group })));
  return others.flat();
}

export const isWholeSuperset = (rows: readonly Row[], ids: readonly string[]): boolean =>
  blocksIn(rows).some((b) => b.length > 1 && b.every((r) => ids.includes(r.clientId)) && b.length === rows.filter((r) => ids.includes(r.clientId)).length);

/** These rows as normal exercises, where they stand. */
export const takeApart = <T extends Row>(rows: T[], ids: readonly string[]): T[] =>
  (rows.some((r) => ids.includes(r.clientId) && r.superset_group_id) ? rows.map((r) => (ids.includes(r.clientId) ? { ...r, superset_group_id: null } : r)) : rows);
