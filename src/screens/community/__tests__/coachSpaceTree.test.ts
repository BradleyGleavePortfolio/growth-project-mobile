/**
 * COACH-SPACE-LAYERS-M T1 to T6: the coach's space tree, read from GET /community/cohorts rows with parent_id and
 * sort_order (b#1272 CONTRACT 7325950774): group by parent_id, siblings by sort_order (stable); at most 3 levels; only a
 * section holds spaces. The phone never hides a row the server listed: a row whose section is missing, is not a section
 * or loops back sits at the top level. Names and ids are made up; the k01 drawing's layers.
 */
import { MAX_LEVEL, coachSpaceTree, insideChoices, showsTag, visibleRows, type TreeRow } from '../coachSpaceTree';
import type { CoachCohort } from '../../../api/coachCommunityApi';

const uuid = (n: number) => `${String(n).padStart(8, '0')}-0000-4000-8000-000000000000`;
const row = (n: number, name: string, extra: Partial<CoachCohort> & Record<string, unknown> = {}): CoachCohort => ({
  id: uuid(n), name, member_count: 12, unread_count: 0, kind: 'chat', visibility: 'clients', parent_id: null, ...extra,
});
// k01: Announcements, Everyone, SPRING 8-WEEK PROGRAM (Program chat, WEEKLY CHECK-INS (Week 3), Food questions), OPEN TO ALL.
const K01 = [
  row(11, 'Announcements', { kind: 'announcement', sort_order: 0 }),
  row(12, 'Everyone', { sort_order: 1 }),
  row(13, 'Spring 8-week program', { kind: 'section', visibility: 'package', sort_order: 2 }),
  row(14, 'Program chat', { visibility: 'package', parent_id: uuid(13), sort_order: 0 }),
  row(15, 'Weekly check-ins', { kind: 'section', visibility: 'package', parent_id: uuid(13), sort_order: 1 }),
  row(16, 'Week 3', { visibility: 'package', parent_id: uuid(15), sort_order: 0 }),
  row(17, 'Food questions', { visibility: 'package', parent_id: uuid(13), sort_order: 2 }),
  row(18, 'Open to all', { kind: 'section', visibility: 'public', sort_order: 3 }),
  row(19, 'Morning Mobility', { visibility: 'public', parent_id: uuid(18), sort_order: 0, member_count: 212 }),
];
const shape = (rows: TreeRow[]) => rows.map((r) => [r.cohort.name, r.level]);
const K01_SHAPE = [
  ['Announcements', 1], ['Everyone', 1], ['Spring 8-week program', 1], ['Program chat', 2], ['Weekly check-ins', 2],
  ['Week 3', 3], ['Food questions', 2], ['Open to all', 1], ['Morning Mobility', 2],
];

describe('T1: the tree in k01 order, each row with its level', () => {
  it('groups by parent_id and orders siblings by sort_order', () => {
    expect(shape(coachSpaceTree(K01))).toEqual(K01_SHAPE);
    expect(MAX_LEVEL).toBe(3);
  });
  it('the server list order does not decide it: reversed, the same tree', () => {
    expect(shape(coachSpaceTree([...K01].reverse()))).toEqual(K01_SHAPE);
  });
  it('equal or missing sort_order keeps the server order among siblings (stable); a missing one goes last', () => {
    const list = [row(1, 'B', { sort_order: 1 }), row(2, 'A', { sort_order: 1 }), row(3, 'New'), row(4, 'C', { sort_order: 0 })];
    expect(coachSpaceTree(list).map((r) => r.cohort.name)).toEqual(['C', 'B', 'A', 'New']);
  });
  it('a server without layers (no parent_id, no sort_order): every row at the top level in the server order', () => {
    const old = K01.map(({ parent_id: _p, sort_order: _s, ...c }) => c as CoachCohort);
    expect(shape(coachSpaceTree(old))).toEqual(old.map((c) => [c.name, 1]));
  });
  it('each row knows its section and the sections above it', () => {
    const tree = coachSpaceTree(K01);
    const week3 = tree.find((r) => r.cohort.name === 'Week 3') as TreeRow;
    expect(week3.parent?.id).toBe(uuid(15));
    expect(week3.ancestors).toEqual([uuid(13), uuid(15)]);
    expect(tree.find((r) => r.cohort.name === 'Everyone')?.parent).toBeNull();
  });
});

describe('T2: no listed row is ever lost: a bad parent sits at the top level', () => {
  it.each([
    ['a section missing from the list', { parent_id: uuid(99) }],
    ['a chat space as parent', { parent_id: uuid(12) }],
    ['itself as parent', { parent_id: uuid(30) }],
  ])('%s', (_case, extra) => {
    const list = [...K01, row(30, 'Lost', { sort_order: 9, ...extra })];
    const tree = coachSpaceTree(list);
    expect(tree).toHaveLength(list.length);
    expect(tree.find((r) => r.cohort.name === 'Lost')).toEqual(expect.objectContaining({ level: 1, parent: null }));
  });
  it('a loop (two sections inside each other): both drawn, the first in the list at the top level', () => {
    const list = [row(1, 'Top', { sort_order: 0 }), row(31, 'Loop A', { kind: 'section', parent_id: uuid(32) }), row(32, 'Loop B', { kind: 'section', parent_id: uuid(31) })];
    expect(shape(coachSpaceTree(list))).toEqual([['Top', 1], ['Loop A', 1], ['Loop B', 2]]);
  });
});

describe('T3: tags only on sections and top-level spaces, and on a nested row unlike its section (index.md :55)', () => {
  it('k01: Announcements, Everyone, the two top sections carry their tag; nothing nested does', () => {
    const tagged = coachSpaceTree(K01).filter(showsTag).map((r) => r.cohort.name);
    expect(tagged).toEqual(['Announcements', 'Everyone', 'Spring 8-week program', 'Open to all']);
  });
  it('a nested space for all clients inside a package section shows its own tag', () => {
    const list = [...K01, row(20, 'Clients corner', { parent_id: uuid(13), sort_order: 3 })];
    expect(showsTag(coachSpaceTree(list).find((r) => r.cohort.name === 'Clients corner') as TreeRow)).toBe(true);
  });
});

describe('T4: a folded section hides every row below it, and only those', () => {
  const tree = coachSpaceTree(K01);
  it('Weekly check-ins folded: Week 3 alone is hidden', () => {
    expect(visibleRows(tree, new Set([uuid(15)])).map((r) => r.cohort.name)).toEqual(K01_SHAPE.map(([n]) => n).filter((n) => n !== 'Week 3'));
  });
  it('Spring folded: its four rows are hidden, the section itself stays', () => {
    expect(visibleRows(tree, new Set([uuid(13)])).map((r) => r.cohort.name)).toEqual(['Announcements', 'Everyone', 'Spring 8-week program', 'Open to all', 'Morning Mobility']);
  });
});

describe('T5: Inside offers the sections a new space can sit in, at most 3 levels deep', () => {
  it('top and second-level sections, in tree order; never a space, a third-level section or a provisional row', () => {
    const list = [
      ...K01,
      row(21, 'Deep', { kind: 'section', parent_id: uuid(15), sort_order: 1 }),
      { ...row(22, 'Pending'), id: 'optimistic:Pending', kind: 'section' },
    ];
    expect(insideChoices(list).map((r) => [r.cohort.name, r.level])).toEqual([['Spring 8-week program', 1], ['Weekly check-ins', 2], ['Open to all', 1]]);
  });
  it('no sections, or no list yet: nothing but the top level', () => {
    expect(insideChoices(K01.filter((c) => c.kind !== 'section'))).toEqual([]);
    expect(insideChoices([])).toEqual([]);
  });
});
