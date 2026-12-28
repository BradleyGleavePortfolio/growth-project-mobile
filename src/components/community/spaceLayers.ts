/**
 * spaceLayers (COMMUNITY-TREE-LAYERS-M; 203-D62, #203-E124; C6CHAT-S-V2 c01 and x1): the coach's sections and nesting,
 * built from her one space list (GET /community/cohorts, each row's parent_id and sort_order from COMMUNITY-LAYERS-BE).
 * Pure, one copy: useSpaceTree reads it for Home and the drawer, so they never disagree.
 *   - A section (kind 'section') holds spaces and other sections, up to 3 levels (owner #C6S2-LAYERS-DEPTH).
 *   - Siblings follow the coach's order (sort_order); a row without one keeps the server's order, after those with one.
 *   - A space or section whose parent is not a section in her list (one she cannot see, a bad link, a loop) sits at the
 *     top level, so nothing the server lets her read is dropped.
 *   - A section with no space under it is not drawn: its header would open nothing.
 *   - LOCKED-SECTIONS-M (Style 3): a section she cannot open (`lock`) is drawn in its place with nothing under it. A
 *     locked row inside it is its own lock again and is not drawn; a row she can open inside it sits at the top level,
 *     as one whose section she lacks.
 */
import type { SpaceItem, SpaceLock, SpaceRow, SpaceSection } from './SpaceTree';

type Layered = { id: string; name: string; parent_id?: string | null; sort_order?: number; lock?: SpaceLock };

const rank = (c: Layered) => c.sort_order ?? Number.MAX_SAFE_INTEGER;
const inCoachOrder = <T extends Layered>(list: readonly T[]): T[] => [...list].sort((a, b) => rank(a) - rank(b));

export const isSection = (item: SpaceItem): item is SpaceSection => 'rows' in item;

/** Her top-level spaces (for Spaces) and the coach's top-level sections, each holding its spaces and inner sections. */
export function layerSpaces<T extends Layered>(
  sections: readonly T[],
  spaces: readonly T[],
  toRow: (space: T) => SpaceRow,
): { top: SpaceRow[]; sections: SpaceSection[] } {
  const sectionIds = new Set(sections.map((s) => s.id));
  const holds = new Set(sections.filter((s) => !s.lock).map((s) => s.id));
  const shut = new Set(sections.filter((s) => s.lock).map((s) => s.id));
  const under = new Map<string, T[]>();
  const roots: T[] = [];
  const covered = new Set<string>();
  for (const c of [...sections, ...spaces]) {
    if (c.parent_id != null && holds.has(c.parent_id)) under.set(c.parent_id, [...(under.get(c.parent_id) ?? []), c]);
    else if (c.lock && c.parent_id != null && shut.has(c.parent_id)) covered.add(c.id);
    else roots.push(c);
  }
  const placed = new Set<string>(covered);
  const build = (s: T): SpaceSection | null => {
    placed.add(s.id);
    if (s.lock) return { key: s.id, title: s.name, rows: [], layer: true, lock: s.lock };
    const rows: SpaceItem[] = [];
    for (const c of inCoachOrder(under.get(s.id) ?? [])) {
      if (placed.has(c.id)) continue; // a loop of sections: each is drawn once, where it is first reached
      if (!sectionIds.has(c.id)) {
        placed.add(c.id);
        rows.push(toRow(c));
      } else {
        const inner = build(c);
        if (inner) rows.push(inner);
      }
    }
    return rows.length ? { key: s.id, title: s.name, rows, layer: true } : null;
  };
  const top: SpaceRow[] = [];
  const layered: SpaceSection[] = [];
  const addSection = (s: T) => {
    const built = placed.has(s.id) ? null : build(s);
    if (built) layered.push(built);
  };
  for (const c of inCoachOrder(roots)) {
    if (!sectionIds.has(c.id)) top.push(toRow(c));
    else addSection(c);
  }
  // Sections no root reaches (they point at each other) sit at the top level, in the coach's order.
  for (const s of inCoachOrder(sections)) addSection(s);
  return { top, sections: layered };
}

/** `row` right after the space `id`, in whichever section holds that space; null when none does (CLIENT-COMMUNITY-HOME-M). */
export function placeUnder(sections: readonly SpaceSection[], id: string, row: SpaceRow): SpaceSection[] | null {
  let found = false;
  const put = (sec: SpaceSection): SpaceSection => ({ ...sec, rows: sec.rows.flatMap((item): SpaceItem[] => {
    if (isSection(item)) return [put(item)];
    if (item.key !== id) return [item];
    found = true;
    return [item, row];
  }) });
  const next = sections.map(put);
  return found ? next : null;
}

/** What is new under a section, inner sections included (a folded section shows it, c01 "2 new"). A space on Mute all
 *  adds nothing, as the server leaves it out of its own number. */
export const foldCount = (sec: SpaceSection): number =>
  sec.rows.reduce((n, item) => n + (isSection(item) ? foldCount(item) : item.muted ? 0 : item.badge ?? 0), 0);

/** The drawer's Jump field: the rows whose name holds `query`, under the sections above them. A coach's section whose
 *  own name holds it keeps all of it; today's headers (Spaces, Direct messages) match by their rows only. */
export function filterSections(sections: readonly SpaceSection[], query: string): SpaceSection[] {
  const q = query.trim().toLowerCase();
  const hit = (name: string) => name.toLowerCase().includes(q);
  const keep = (sec: SpaceSection): SpaceSection | null => {
    if (sec.layer && hit(sec.title)) return sec;
    const rows = sec.rows.flatMap((item): SpaceItem[] => {
      if (!isSection(item)) return hit(item.label) ? [item] : [];
      const inner = keep(item);
      return inner ? [inner] : [];
    });
    return rows.length ? { ...sec, rows } : null;
  };
  return sections.flatMap((sec) => keep(sec) ?? []);
}
