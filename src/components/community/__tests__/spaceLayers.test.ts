/**
 * COMMUNITY-TREE-LAYERS-M (203-D62, #203-E124; C6CHAT-S-V2 c01 and x1): the client's half of layers, the pure part.
 * spaceLayers turns her one space list (GET /community/cohorts, with COMMUNITY-LAYERS-BE's parent_id and sort_order)
 * into the coach's sections and nesting: her top-level spaces for Spaces, then the coach's top-level sections, each
 * with its spaces and inner sections in the coach's order. A space or section whose parent she cannot see sits at the
 * top level (the row's rule). The rows below are the drawing's (S2_l1_edit has the full layout, Week 3 included).
 */
import { filterSections, foldCount, isSection, layerSpaces } from '../spaceLayers';
import type { SpaceItem, SpaceRow, SpaceSection } from '../SpaceTree';

type Space = { id: string; name: string; kind?: string; parent_id?: string | null; sort_order?: number; unread_count?: number };
const sp = (id: string, name: string, parent_id: string | null, sort_order: number, extra: Partial<Space> = {}): Space => ({ id, name, kind: 'chat', parent_id, sort_order, ...extra });
const sec = (id: string, name: string, parent_id: string | null, sort_order: number): Space => sp(id, name, parent_id, sort_order, { kind: 'section' });
const toRow = (c: Space): SpaceRow => ({ key: c.id, label: c.name, icon: 'hash', badge: c.unread_count, target: { kind: 'space', id: c.id } });

// The drawing's layout (S2_l1_edit), in a shuffled server order: the tree follows sort_order, not the list's order.
const SECTIONS = [sec('s-open', 'Open to all', null, 3), sec('s-weekly', 'Weekly check-ins', 's-spring', 1), sec('s-spring', 'Spring 8-week program', null, 2)];
const SPACES = [
  sp('c-week3', 'Week 3', null, 4),
  sp('c-food', 'Food questions', 's-spring', 2, { unread_count: 2 }),
  sp('c-week2', 'Week 2', 's-weekly', 1, { unread_count: 2 }),
  sp('c-every', 'Everyone', null, 1, { unread_count: 3 }),
  sp('c-morning', 'Morning Mobility', 's-open', 0),
  sp('c-week1', 'Week 1', 's-weekly', 0),
  sp('c-program', 'Program chat', 's-spring', 0),
  sp('c-ann', 'Announcements', null, 0, { kind: 'announcement', unread_count: 1 }),
];

/** The tree as text: a section is "title[children]", a space its label. */
const shape = (items: readonly SpaceItem[]): string => items.map((i) => (isSection(i) ? `${i.title}[${shape(i.rows)}]` : i.label)).join(', ');

describe('COMMUNITY-TREE-LAYERS-M spaceLayers: the coach\'s sections and nesting from her one list', () => {
  it('c01 / x1: top-level spaces for Spaces, then the top-level sections, each in the coach\'s order (sort_order), nested up to 3 levels', () => {
    const tree = layerSpaces(SECTIONS, SPACES, toRow);
    expect(tree.top.map((r) => r.label)).toEqual(['Announcements', 'Everyone', 'Week 3']);
    expect(shape(tree.sections)).toBe('Spring 8-week program[Program chat, Weekly check-ins[Week 1, Week 2], Food questions], Open to all[Morning Mobility]');
    // A coach's section is marked as one (its folded count shows); each keeps its id as its key.
    expect(tree.sections.map((s) => [s.key, s.layer])).toEqual([['s-spring', true], ['s-open', true]]);
    const spring = tree.sections[0];
    const weekly = spring.rows.find(isSection) as SpaceSection;
    expect([weekly.key, weekly.title, weekly.layer]).toEqual(['s-weekly', 'Weekly check-ins', true]);
  });

  it('a space inside a section she cannot see (not in her list) sits at the top level, in the coach\'s order', () => {
    const spaces = [...SPACES, sp('c-coaches', 'Coaches corner', 's-hidden', 2), sp('c-phase2', 'Phase 2 chat', 's-phase2', 0)];
    // An inner section whose outer section she cannot see is a top-level section.
    const sections = [...SECTIONS, sec('s-phase2', 'Phase 2', 's-hidden', 5)];
    const tree = layerSpaces(sections, spaces, toRow);
    expect(tree.top.map((r) => r.label)).toEqual(['Announcements', 'Everyone', 'Coaches corner', 'Week 3']);
    expect(shape(tree.sections)).toBe('Spring 8-week program[Program chat, Weekly check-ins[Week 1, Week 2], Food questions], Open to all[Morning Mobility], Phase 2[Phase 2 chat]');
  });

  it('a section with no space under it that she can see is not drawn (no header that opens nothing), at any level', () => {
    const sections = [...SECTIONS, sec('s-empty', 'Coming soon', null, 6), sec('s-inner-empty', 'Later weeks', 's-spring', 3), sec('s-outer', 'Outer', null, 7), sec('s-only-inner', 'Only inner', 's-outer', 0)];
    const tree = layerSpaces(sections, SPACES, toRow);
    expect(tree.sections.map((s) => s.title)).toEqual(['Spring 8-week program', 'Open to all']);
    expect(shape(tree.sections[0].rows)).toBe('Program chat, Weekly check-ins[Week 1, Week 2], Food questions');
  });

  it('bad links never lose a space: a parent that is a chat space, or a loop of sections, lands at the top level', () => {
    const spaces = [...SPACES, sp('c-odd', 'Odd one', 'c-every', 9), sp('c-loop', 'Loop chat', 's-loop-a', 0)];
    const sections = [...SECTIONS, sec('s-loop-a', 'Loop A', 's-loop-b', 8), sec('s-loop-b', 'Loop B', 's-loop-a', 9)];
    const tree = layerSpaces(sections, spaces, toRow);
    expect(tree.top.map((r) => r.label)).toEqual(['Announcements', 'Everyone', 'Week 3', 'Odd one']);
    // The loop is drawn once: its first section in the coach's order at the top, the other inside it.
    expect(shape(tree.sections)).toBe('Spring 8-week program[Program chat, Weekly check-ins[Week 1, Week 2], Food questions], Open to all[Morning Mobility], Loop A[Loop chat]');
  });

  it('an older server (no parent_id, no sort_order) keeps today\'s flat list in the server\'s order, and its sections hold nothing', () => {
    const flat = SPACES.map(({ parent_id: _p, sort_order: _s, ...c }) => c);
    const tree = layerSpaces(SECTIONS.map(({ parent_id: _p, sort_order: _s, ...c }) => c), flat, toRow);
    expect(tree.top.map((r) => r.label)).toEqual(['Week 3', 'Food questions', 'Week 2', 'Everyone', 'Morning Mobility', 'Week 1', 'Program chat', 'Announcements']);
    expect(tree.sections).toEqual([]);
  });

  it('foldCount adds up the counts under a section, inner sections included', () => {
    const tree = layerSpaces(SECTIONS, SPACES, toRow);
    const spring = tree.sections[0];
    expect(foldCount(spring)).toBe(4);
    expect(foldCount(spring.rows.find(isSection) as SpaceSection)).toBe(2);
    expect(foldCount(tree.sections[1])).toBe(0);
  });

  it('filterSections (the drawer\'s Jump field) keeps matching spaces with the sections above them; a section\'s own name keeps all of it', () => {
    const tree = layerSpaces(SECTIONS, SPACES, toRow);
    const all: SpaceSection[] = [{ key: 'spaces', title: 'Spaces', rows: tree.top }, ...tree.sections];
    expect(shape(filterSections(all, 'week 2'))).toBe('Spring 8-week program[Weekly check-ins[Week 2]]');
    expect(shape(filterSections(all, 'week 3'))).toBe('Spaces[Week 3]');
    // "Spring 8-week program" holds "week": the section's own name keeps all of it, beside the top-level match.
    expect(shape(filterSections(all, 'week'))).toBe('Spaces[Week 3], Spring 8-week program[Program chat, Weekly check-ins[Week 1, Week 2], Food questions]');
    expect(shape(filterSections(all, 'SPRING'))).toBe('Spring 8-week program[Program chat, Weekly check-ins[Week 1, Week 2], Food questions]');
    expect(shape(filterSections(all, 'check-ins'))).toBe('Spring 8-week program[Weekly check-ins[Week 1, Week 2]]');
    // Today's own headers (Spaces, Direct messages) filter by row, as before: their title is not a match.
    expect(shape(filterSections(all, 'spaces'))).toBe('');
    expect(filterSections(all, 'zzz')).toEqual([]);
  });
});
