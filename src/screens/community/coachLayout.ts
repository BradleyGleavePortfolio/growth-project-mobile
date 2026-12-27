/**
 * COACH-EDIT-LAYOUT-M: Edit layout's draft (C6CHAT-S-V2 l1 and l3). The coach moves spaces on the phone only; Done
 * saves the whole layout in one PATCH /community/workspaces/:id/layout (b#1272 CONTRACT 7325950774); leaving asks first.
 *
 * The draft is each parent's spaces in order (null: the top level). The rows it draws are coachSpaceTree's own, fed the
 * draft's parent_id and sort_order, so the Home and Edit layout read one tree. A move changes only where a space sits:
 * the server keeps each space's visibility (the CONTRACT's rule), so the phone sends id, parent_id and sort_order only.
 * Only a section holds spaces and at most MAX_LEVEL levels exist: Move to offers no place that breaks either.
 *
 * The top level is its spaces first and its sections after them, each moved among its own kind, because the Home and the
 * client's list (spaceLayers) draw it so: what the coach sees here is what everybody gets. Inside a section the two mix.
 */
import type { CoachCohort, LayoutRow } from '../../api/coachCommunityApi';
import { MAX_LEVEL, coachSpaceTree, isSection, type TreeRow } from './coachSpaceTree';

/** Each parent's spaces in order: a section's id (every section has its key, an empty one too), or null for the top level. */
export type LayoutDraft = ReadonlyMap<string | null, readonly string[]>;

/** Rows the server has: a space still being made (its provisional row) has nowhere to be saved yet. */
const saved = (list: readonly CoachCohort[]) => list.filter((c) => !c.id.startsWith('optimistic:'));

function add(out: Map<string | null, string[]>, parent: string | null, id: string): void {
  out.set(parent, [...(out.get(parent) ?? []), id]);
}

/** The layout as the server numbers it: an old one can have a section over a space at the top level. */
function serverLayout(list: readonly CoachCohort[]): Map<string | null, string[]> {
  const out = new Map<string | null, string[]>();
  for (const r of coachSpaceTree(saved(list))) {
    add(out, r.parent?.id ?? null, r.cohort.id);
    if (isSection(r.cohort)) out.set(r.cohort.id, []);
  }
  return out;
}

/** The top level's spaces before its sections, each kind in its own order. */
function spacesFirst(layout: Map<string | null, readonly string[]>): LayoutDraft {
  const top = layout.get(null) ?? [];
  return layout.set(null, [...top.filter((id) => !layout.has(id)), ...top.filter((id) => layout.has(id))]);
}

/** The layout the server sent, as everybody sees it. */
export const draftOf = (list: readonly CoachCohort[]): LayoutDraft => spacesFirst(serverLayout(list));

/**
 * The draft against a newer list (a space made from Edit layout, one deleted elsewhere): what the coach moved stays
 * where it was put, a space gone is dropped, and a space new to the draft (or whose section is gone) goes last in its
 * section from the server, else last of its kind at the top level.
 */
export function reconcile(draft: LayoutDraft, list: readonly CoachCohort[]): LayoutDraft {
  const live = saved(list);
  const byId = new Map(live.map((c) => [c.id, c]));
  const out = new Map<string | null, string[]>();
  const placed = new Set<string>();
  const walk = (parent: string | null) => {
    for (const id of draft.get(parent) ?? []) {
      if (!byId.has(id) || placed.has(id)) continue;
      placed.add(id);
      add(out, parent, id);
      if (!isSection(byId.get(id) as CoachCohort)) continue;
      out.set(id, []);
      walk(id);
    }
  };
  walk(null);
  for (const r of coachSpaceTree(live)) {
    if (placed.has(r.cohort.id)) continue;
    placed.add(r.cohort.id);
    add(out, r.parent && placed.has(r.parent.id) ? r.parent.id : null, r.cohort.id);
    if (isSection(r.cohort)) out.set(r.cohort.id, []);
  }
  return spacesFirst(out);
}

/** The list as the draft has it: each saved row with the draft's parent_id and its place as sort_order. */
export function applyDraft(list: readonly CoachCohort[], draft: LayoutDraft): CoachCohort[] {
  const byId = new Map(saved(list).map((c) => [c.id, c]));
  const out: CoachCohort[] = [];
  for (const [parent, ids] of draft) {
    ids.forEach((id, i) => {
      const c = byId.get(id);
      if (c) out.push({ ...c, parent_id: parent, sort_order: i });
    });
  }
  return out;
}

/** The draft's rows in tree order (level, section, sections above), as coachSpaceTree draws them. */
export function draftRows(list: readonly CoachCohort[], draft: LayoutDraft): TreeRow[] {
  return coachSpaceTree(applyDraft(list, draft));
}

function placeOf(draft: LayoutDraft, id: string): { parent: string | null; index: number; ids: readonly string[] } | null {
  for (const [parent, ids] of draft) {
    const index = ids.indexOf(id);
    if (index >= 0) return { parent, index, ids };
  }
  return null;
}

/** The section a space sits in now (null: the top level). */
export function parentOf(draft: LayoutDraft, id: string): string | null {
  return placeOf(draft, id)?.parent ?? null;
}

/** What it is moved among: everything in its section; at the top level the spaces, or the sections. */
const beside = (draft: LayoutDraft, at: { parent: string | null; ids: readonly string[] }, id: string) =>
  at.ids.filter((x) => at.parent !== null || draft.has(x) === draft.has(id));

/** Whether Move up (-1) or Move down (+1) can move it: never past the first or last place among what it is moved among. */
export function canMoveBy(draft: LayoutDraft, id: string, step: -1 | 1): boolean {
  const at = placeOf(draft, id);
  return !!at && beside(draft, at, id).includes(at.ids[at.index + step]);
}

/** Move up / Move down: one place in the same section, or among its kind at the top level. */
export function moveBy(draft: LayoutDraft, id: string, step: -1 | 1): LayoutDraft {
  const at = placeOf(draft, id);
  if (!at || !canMoveBy(draft, id, step)) return draft;
  const ids = [...at.ids];
  [ids[at.index], ids[at.index + step]] = [ids[at.index + step], ids[at.index]];
  return new Map(draft).set(at.parent, ids);
}

/** Move here: last in the picked section (null: last of its kind at the top level); its own place again changes nothing. */
export function moveInto(draft: LayoutDraft, id: string, parent: string | null): LayoutDraft {
  const at = placeOf(draft, id);
  if (!at || at.parent === parent) return draft;
  const next = new Map(draft);
  next.set(at.parent, at.ids.filter((x) => x !== id));
  next.set(parent, [...(draft.get(parent) ?? []), id]);
  return spacesFirst(next);
}

/** What a screen reader hears after a move: "Food questions, now 2 of 3 in Spring 8-week program." */
export function placeWords(list: readonly CoachCohort[], draft: LayoutDraft, id: string): string | null {
  const at = placeOf(draft, id);
  const name = (x: string | null) => list.find((c) => c.id === x)?.name;
  if (!at || !name(id)) return null;
  const among = beside(draft, at, id);
  const section = name(at.parent);
  return `${name(id)}, now ${among.indexOf(id) + 1} of ${among.length}${section ? ` in ${section}` : ''}.`;
}

/**
 * The sections a space can move into, in tree order: never itself or a section inside it, and only where everything
 * it holds stays within MAX_LEVEL levels. The top level always takes it.
 *
 * FIX-CELM-1 (LS C2): a section counts as two levels, since it must keep room for a space inside it (New space offers no
 * section at the third level, FIX-CSLM-1: one rule for both paths), and so does every section it holds. Its own section
 * now stays on offer, where the sheet marks it "(now)".
 */
export function moveTargets(rows: readonly TreeRow[], id: string): TreeRow[] {
  const self = rows.find((r) => r.cohort.id === id);
  if (!self) return [];
  const moved = [self, ...rows.filter((r) => r.ancestors.includes(id))];
  const height = Math.max(...moved.map((r) => r.level - self.level + (isSection(r.cohort) ? 2 : 1)));
  return rows.filter(
    (r) => isSection(r.cohort) && r.cohort.id !== id && !r.ancestors.includes(id)
      && (r.cohort.id === self.parent?.id || r.level + height <= MAX_LEVEL),
  );
}

/** Whether `ids` is `was` with some spaces taken out and the rest in the same order. */
function keptOrder(ids: readonly string[], was: readonly string[]): boolean {
  let at = 0;
  for (const id of ids) {
    while (at < was.length && was[at] !== id) at += 1;
    if (at === was.length) return false;
    at += 1;
  }
  return true;
}

/**
 * What Done sends. The server numbers spaces across the whole community (b#1272 adds a new one after the highest), so
 * a section's numbers rise but are not 0, 1, 2. A section that kept its spaces in their order (or only lost some) sends
 * nothing: a space not sent keeps its section and number (the CONTRACT). In a section that changed, each space is
 * numbered 0, 1, 2 by its place and sent unless it already holds that section and number, so the server ends with
 * exactly the draft. Nothing moved: nothing to send, not even an old top level that has a section over a space; the first
 * Done that saves a move saves that as it is shown.
 */
export function layoutChanges(list: readonly CoachCohort[], draft: LayoutDraft): LayoutRow[] {
  const byId = new Map(saved(list).map((c) => [c.id, c]));
  const shown = draftOf(list);
  if ([...draft].every(([parent, ids]) => keptOrder(ids, shown.get(parent) ?? []))) return [];
  const server = serverLayout(list);
  const out: LayoutRow[] = [];
  for (const [parent, ids] of draft) {
    if (keptOrder(ids, server.get(parent) ?? [])) continue;
    ids.forEach((id, i) => {
      const c = byId.get(id);
      if (c && ((c.parent_id ?? null) !== parent || c.sort_order !== i)) out.push({ id, parent_id: parent, sort_order: i });
    });
  }
  return out;
}

/** l3's line: "{space} keeps its own visibility: {visibility}." in New space's words; any other value draws none. */
const VISIBILITY: Record<string, string> = {
  clients: 'All my clients',
  package: 'Included with a package',
  public: 'Public',
};
export function keepsVisibilityLine(c: CoachCohort): string | null {
  const words = c.visibility ? VISIBILITY[c.visibility] : undefined;
  return words ? `${c.name} keeps its own visibility: ${words}.` : null;
}
