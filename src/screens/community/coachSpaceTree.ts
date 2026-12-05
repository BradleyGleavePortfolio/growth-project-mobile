/**
 * COACH-SPACE-LAYERS-M: the coach's spaces as the layers C6CHAT-S-V2 k01 draws, from GET /community/cohorts rows with
 * parent_id and sort_order (b#1272 CONTRACT 7325950774): rows grouped by parent_id, siblings by sort_order (stable, so
 * equal or missing values keep the server's order; a missing one, a provisional row, goes last). Only a section holds
 * spaces and at most 3 levels exist (level 1 = the top). The server checks both; the phone never hides a listed row:
 * one whose section is not in the list, is not a section, is itself or loops back sits at the top level.
 */
import type { CoachCohort } from '../../api/coachCommunityApi';

/** At most 3 levels (owner #C6S2-LAYERS-DEPTH "3 or 1 is fine"; v1's "Spaces can sit up to 3 levels deep."). */
export const MAX_LEVEL = 3;
/** One level steps in this far (k01: 18 pt per level). */
export const INDENT = 18;

export type TreeRow = {
  cohort: CoachCohort;
  /** 1 = the top level. */
  level: number;
  /** Its section, or null at the top level. */
  parent: CoachCohort | null;
  /** The ids of the sections above it, top first. */
  ancestors: string[];
};

export const isSection = (c: CoachCohort): boolean => c.kind === 'section';

/** The rows in tree order: each section followed by what sits inside it. */
export function coachSpaceTree(list: readonly CoachCohort[]): TreeRow[] {
  const byId = new Map(list.map((c) => [c.id, c]));
  const order = new Map(list.map((c, i) => [c.id, i]));
  const rank = (c: CoachCohort) => (typeof c.sort_order === 'number' ? c.sort_order : Number.POSITIVE_INFINITY);
  const bySort = (a: CoachCohort, b: CoachCohort) => rank(a) - rank(b) || (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0);
  const children = new Map<string, CoachCohort[]>();
  const roots: CoachCohort[] = [];
  for (const c of list) {
    const p = c.parent_id ? byId.get(c.parent_id) : undefined;
    if (p && p.id !== c.id && isSection(p)) children.set(p.id, [...(children.get(p.id) ?? []), c]);
    else roots.push(c);
  }
  const rows: TreeRow[] = [];
  const seen = new Set<string>();
  const visit = (c: CoachCohort, parent: CoachCohort | null, ancestors: string[]) => {
    if (seen.has(c.id)) return;
    seen.add(c.id);
    rows.push({ cohort: c, level: ancestors.length + 1, parent, ancestors });
    for (const k of [...(children.get(c.id) ?? [])].sort(bySort)) visit(k, c, [...ancestors, c.id]);
  };
  for (const r of [...roots].sort(bySort)) visit(r, null, []);
  // A loop has no way in from the top: its first row in the server's list starts it at the top level.
  for (const c of list) visit(c, null, []);
  return rows;
}

/** Rows to draw while some sections are folded: a folded section keeps its own row and hides all below it. */
export function visibleRows(rows: readonly TreeRow[], folded: ReadonlySet<string>): TreeRow[] {
  return rows.filter((r) => !r.ancestors.some((id) => folded.has(id)));
}

/**
 * A visibility tag shows on sections and top-level spaces (k01), and on a nested row whose visibility is not its
 * section's (C6CHAT-S-V2 index.md :55), so a space never reads as its section's audience when it is not.
 */
export function showsTag(row: TreeRow): boolean {
  return row.parent === null || (row.cohort.visibility ?? null) !== (row.parent.visibility ?? null);
}

/** The sections a new space can sit in (its level stays at most MAX_LEVEL), in tree order; never a provisional row. */
export function insideChoices(list: readonly CoachCohort[]): TreeRow[] {
  return coachSpaceTree(list).filter(
    (r) => isSection(r.cohort) && r.level < MAX_LEVEL && !r.cohort.id.startsWith('optimistic:'),
  );
}
