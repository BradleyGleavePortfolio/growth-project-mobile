/**
 * COACH-LAYOUT-DRAG-M: where a dragged row lands on Edit layout (C6CHAT-S-V2 l2). While a row is lifted, the other
 * drawn rows close up without it and without what it holds, and the finger picks the gap between them nearest the
 * lifted row. The row above that gap decides the place: none is first at the top level, an open section takes it first
 * inside, a space or a folded section takes it right after itself among its own siblings. Only where Move to would
 * offer it (moveTargets: never inside itself, never past MAX_LEVEL levels with what it holds); a deeper place steps out
 * to right after the section it would break. A drop changes the draft only; Done saves it, as every move on the page.
 */
import { moveTargets, parentOf, type LayoutDraft } from './coachLayout';
import { isSection, type TreeRow } from './coachSpaceTree';

/** A section's id (null: the top level) and the place among its spaces, counted without the lifted one. */
export type Place = { parent: string | null; index: number };

/** The drawn rows a lifted row lands between: every one but it and what it holds. */
export function dropRows(shown: readonly TreeRow[], id: string): TreeRow[] {
  return shown.filter((r) => r.cohort.id !== id && !r.ancestors.includes(id));
}

/** The gap (0: above every row) nearest the lifted row's top, which began at `from` and has moved `dy`. */
export function nearestGap(heights: readonly number[], from: number, dy: number): number {
  const to = from + dy;
  let best = 0;
  let top = 0;
  heights.forEach((h, i) => {
    top += h;
    if (Math.abs(top - to) < Math.abs(sumTo(heights, best) - to)) best = i + 1;
  });
  return best;
}

/** The height of the rows above gap k. */
export const sumTo = (heights: readonly number[], k: number): number => heights.slice(0, k).reduce((a, h) => a + h, 0);

/** Right after `sibling` among its own siblings. */
function after(draft: LayoutDraft, sibling: string, id: string): Place {
  const parent = parentOf(draft, sibling);
  return { parent, index: (draft.get(parent) ?? []).filter((x) => x !== id).indexOf(sibling) + 1 };
}

/** Where the lifted row `id` lands in gap `gap` of `drop` (dropRows of the rows drawn with `folded` shut). */
export function dropPlace(
  rows: readonly TreeRow[], draft: LayoutDraft, drop: readonly TreeRow[], gap: number, id: string, folded: ReadonlySet<string>,
): Place {
  const above = gap > 0 ? drop[gap - 1]?.cohort : undefined;
  if (!above) return { parent: null, index: 0 };
  let place = isSection(above) && !folded.has(above.id) ? { parent: above.id, index: 0 } : after(draft, above.id, id);
  const open = new Set(moveTargets(rows, id).map((r) => r.cohort.id));
  while (place.parent !== null && !open.has(place.parent)) place = after(draft, place.parent, id);
  return place;
}

/** The draft with `id` at `to`; its own place again (or a space the draft lacks) changes nothing. */
export function moveToPlace(draft: LayoutDraft, id: string, to: Place): LayoutDraft {
  const from = [...draft].find(([, ids]) => ids.includes(id));
  if (!from) return draft;
  const [parent, ids] = from;
  if (parent === to.parent && ids.indexOf(id) === to.index) return draft;
  const next = new Map(draft).set(parent, ids.filter((x) => x !== id));
  const into = [...(next.get(to.parent) ?? [])];
  into.splice(to.index, 0, id);
  return next.set(to.parent, into);
}

/** l2's spoken line (C6S2-S-52), the section as the coach named it; the top level reads "Top level" (C6S2-S-23). */
export function movingLine(draft: LayoutDraft, rows: readonly TreeRow[], id: string): string {
  const name = (x: string) => rows.find((r) => r.cohort.id === x)?.cohort.name ?? '';
  const parent = parentOf(draft, id);
  const ids = draft.get(parent) ?? [];
  return `Moving ${name(id)} into ${parent === null ? 'Top level' : name(parent)}, ${ids.indexOf(id) + 1} of ${ids.length}`;
}
