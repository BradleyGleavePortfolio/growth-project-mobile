/**
 * COACH-EDIT-LAYOUT-M U1 to U8: Edit layout's draft (coachLayout.ts). The draft is each parent's spaces in order; Move up
 * and Move down swap among siblings; Move to puts a space last in a section; Move to offers only sections that keep
 * everything within 3 levels; Done sends only the rows whose section or place changed, renumbered 0, 1, 2 (b#1272
 * CONTRACT 7325950774: a space not sent keeps its parent and order; LS N1: send only what changed). Names and ids are
 * made up; the k01 drawing's layers plus a level-3 section.
 */
import {
  applyDraft, canMoveBy, draftOf, draftRows, keepsVisibilityLine, layoutChanges, moveBy, moveInto, moveTargets, parentOf,
  reconcile,
} from '../coachLayout';
import { coachSpaceTree } from '../coachSpaceTree';
import type { CoachCohort } from '../../../api/coachCommunityApi';

const uuid = (n: number) => `${String(n).padStart(8, '0')}-0000-4000-8000-000000000000`;
const row = (n: number, name: string, extra: Partial<CoachCohort> & Record<string, unknown> = {}): CoachCohort => ({
  id: uuid(n), name, member_count: 12, unread_count: 0, kind: 'chat', visibility: 'clients', parent_id: null, ...extra,
});
const K01 = [
  row(11, 'Announcements', { kind: 'announcement', sort_order: 0 }),
  row(12, 'Everyone', { sort_order: 1 }),
  row(13, 'Spring 8-week program', { kind: 'section', visibility: 'package', sort_order: 2 }),
  row(14, 'Program chat', { visibility: 'package', parent_id: uuid(13), sort_order: 0 }),
  row(15, 'Weekly check-ins', { kind: 'section', visibility: 'package', parent_id: uuid(13), sort_order: 1 }),
  row(16, 'Week 3', { visibility: 'package', parent_id: uuid(15), sort_order: 0 }),
  row(21, 'Deep', { kind: 'section', visibility: 'package', parent_id: uuid(15), sort_order: 1 }),
  row(17, 'Food questions', { visibility: 'package', parent_id: uuid(13), sort_order: 2 }),
  row(18, 'Open to all', { kind: 'section', visibility: 'public', sort_order: 3 }),
  row(19, 'Morning Mobility', { visibility: 'public', parent_id: uuid(18), sort_order: 0 }),
];
const ids = (...ns: number[]) => ns.map(uuid);
const names = (list: CoachCohort[], draft = draftOf(list)) => draftRows(list, draft).map((r) => [r.cohort.name, r.level]);

describe('U1: the draft is the Home tree', () => {
  it('each parent holds its spaces in tree order; draftRows draws the same tree as the Home', () => {
    const d = draftOf(K01);
    expect(d.get(null)).toEqual(ids(11, 12, 13, 18));
    expect(d.get(uuid(13))).toEqual(ids(14, 15, 17));
    expect(d.get(uuid(15))).toEqual(ids(16, 21));
    expect(d.get(uuid(18))).toEqual(ids(19));
    expect(names(K01)).toEqual(coachSpaceTree(K01).map((r) => [r.cohort.name, r.level]));
    expect(parentOf(d, uuid(17))).toBe(uuid(13));
    expect(parentOf(d, uuid(12))).toBeNull();
  });
  it('a provisional row (a space still being made) is never in the draft', () => {
    const d = draftOf([...K01, row(0, 'Food on the go', { id: 'optimistic:Food on the go', sort_order: 9 })]);
    expect([...d.values()].flat()).not.toContain('optimistic:Food on the go');
  });
});

describe('U2: Move up and Move down', () => {
  it('swap with the sibling above or below, never past the first or last place', () => {
    const d = draftOf(K01);
    expect(moveBy(d, uuid(12), -1).get(null)).toEqual(ids(12, 11, 13, 18));
    expect(moveBy(d, uuid(17), -1).get(uuid(13))).toEqual(ids(14, 17, 15));
    expect(moveBy(d, uuid(11), 1).get(null)).toEqual(ids(12, 11, 13, 18));
    expect([canMoveBy(d, uuid(11), -1), canMoveBy(d, uuid(11), 1)]).toEqual([false, true]);
    expect([canMoveBy(d, uuid(18), -1), canMoveBy(d, uuid(18), 1)]).toEqual([true, false]);
    expect([canMoveBy(d, uuid(19), -1), canMoveBy(d, uuid(19), 1)]).toEqual([false, false]);
    expect(moveBy(d, uuid(11), -1)).toBe(d);
    expect(moveBy(d, uuid(18), 1)).toBe(d);
  });
  it('a section moves with everything inside it', () => {
    const moved = moveBy(draftOf(K01), uuid(13), 1);
    expect(names(K01, moved)).toEqual([
      ['Announcements', 1], ['Everyone', 1], ['Open to all', 1], ['Morning Mobility', 2], ['Spring 8-week program', 1],
      ['Program chat', 2], ['Weekly check-ins', 2], ['Week 3', 3], ['Deep', 3], ['Food questions', 2],
    ]);
  });
});

describe('U3: Move to (Move here)', () => {
  it('puts the space last in the picked section, or last at the top level', () => {
    const d = draftOf(K01);
    const top = moveInto(d, uuid(17), null);
    expect(top.get(null)).toEqual(ids(11, 12, 13, 18, 17));
    expect(top.get(uuid(13))).toEqual(ids(14, 15));
    const open = moveInto(d, uuid(12), uuid(18));
    expect(open.get(uuid(18))).toEqual(ids(19, 12));
    expect(open.get(null)).toEqual(ids(11, 13, 18));
    expect(parentOf(open, uuid(12))).toBe(uuid(18));
  });
  it('its own section again changes nothing', () => {
    const d = draftOf(K01);
    expect(moveInto(d, uuid(17), uuid(13))).toBe(d);
  });
  it('into a section with nothing in it yet', () => {
    const list = [...K01, row(20, 'Coaching corner', { kind: 'section', sort_order: 4 })];
    expect(moveInto(draftOf(list), uuid(11), uuid(20)).get(uuid(20))).toEqual(ids(11));
  });
});

describe('U4: Move to offers only places within 3 levels', () => {
  const targets = (n: number) => moveTargets(draftRows(K01, draftOf(K01)), uuid(n)).map((r) => r.cohort.name);
  it('a space: every section on levels 1 and 2, not a level-3 section (a fourth level)', () => {
    expect(targets(17)).toEqual(['Spring 8-week program', 'Weekly check-ins', 'Open to all']);
    expect(targets(11)).toEqual(['Spring 8-week program', 'Weekly check-ins', 'Open to all']);
  });
  // FIX-CELM-1 (LS C2): Weekly check-ins holds Deep, a section, which counts as two levels (it needs room for a space), so
  // Weekly check-ins fits no section but the one it is in now; Open to all would put Deep at level 3.
  it('a section holding a section: only its own section now, never itself or a section inside it', () => {
    expect(targets(15)).toEqual(['Spring 8-week program']);
  });
  it('a section holding three levels: nowhere but the top level', () => {
    expect(targets(13)).toEqual([]);
  });
  it('a section with nothing inside it (Deep, already at level 3): the level-1 sections, and its own section now', () => {
    expect(targets(21)).toEqual(['Spring 8-week program', 'Weekly check-ins', 'Open to all']);
  });
});

/**
 * FIX-CELM-1 (LS C2, ruling 7420864780): a section counts as two levels in moveTargets, one rule with New space (no
 * section at level 3, FIX-CSLM-1): a section needs room for a space inside it. Every section in what moves keeps that
 * room wherever it lands. Its own section now stays on offer, so the sheet's "(now)" row is always there.
 */
describe('U9: a section keeps room for a space inside it (LS C2)', () => {
  const LIST = [
    ...K01,
    row(20, 'Coaching corner', { kind: 'section', sort_order: 4 }),
    row(22, 'Outer', { kind: 'section', sort_order: 5 }),
    row(23, 'Inner', { kind: 'section', parent_id: uuid(22), sort_order: 0 }),
  ];
  const rows = draftRows(LIST, draftOf(LIST));
  const targets = (n: number) => moveTargets(rows, uuid(n)).map((r) => r.cohort.name);
  it('an empty top-level section goes only into a level-1 section, never a level-2 one', () => {
    expect(targets(20)).toEqual(['Spring 8-week program', 'Open to all', 'Outer']);
  });
  it('a section holding only an empty section fits in no section (its inner section would sit at level 3)', () => {
    expect(targets(22)).toEqual([]);
  });
  it('a space still goes into a level-2 section', () => {
    expect(targets(19)).toEqual(['Spring 8-week program', 'Weekly check-ins', 'Open to all', 'Coaching corner', 'Outer', 'Inner']);
  });
  it('wherever anything lands, a section sits at level 2 at most and a space at level 3 at most (its own place aside)', () => {
    for (const self of rows) {
      const now = parentOf(draftOf(LIST), self.cohort.id);
      for (const to of moveTargets(rows, self.cohort.id)) {
        if (to.cohort.id === now) continue;
        const moved = draftRows(LIST, moveInto(draftOf(LIST), self.cohort.id, to.cohort.id));
        for (const r of moved.filter((m) => m.cohort.id === self.cohort.id || m.ancestors.includes(self.cohort.id))) {
          expect([r.cohort.name, r.level <= (r.cohort.kind === 'section' ? 2 : 3)]).toEqual([r.cohort.name, true]);
        }
      }
    }
  });
});

describe('U5: what Done sends', () => {
  it('nothing moved: nothing to send', () => {
    expect(layoutChanges(K01, draftOf(K01))).toEqual([]);
    const back = moveBy(moveBy(draftOf(K01), uuid(12), -1), uuid(12), 1);
    expect(layoutChanges(K01, back)).toEqual([]);
  });
  it('only the rows whose section or place changed, with exactly id, parent_id and sort_order', () => {
    const d = moveBy(draftOf(K01), uuid(12), -1);
    expect(layoutChanges(K01, d)).toStrictEqual([
      { id: uuid(12), parent_id: null, sort_order: 0 },
      { id: uuid(11), parent_id: null, sort_order: 1 },
    ]);
  });
  it('a move to the top level sends a null parent; the section it left keeps its order and sends nothing', () => {
    const d = moveInto(draftOf(K01), uuid(14), null);
    expect(layoutChanges(K01, d)).toStrictEqual([{ id: uuid(14), parent_id: null, sort_order: 4 }]);
  });
  it('a row the server sent without its number: nothing in a section that did not change, its number in one that did', () => {
    const list = K01.map((c) => (c.id === uuid(19) ? { ...c, sort_order: undefined } : c));
    expect(layoutChanges(list, draftOf(list))).toEqual([]);
    expect(layoutChanges(list, moveInto(draftOf(list), uuid(12), uuid(18)))).toStrictEqual([
      { id: uuid(19), parent_id: uuid(18), sort_order: 0 },
      { id: uuid(12), parent_id: uuid(18), sort_order: 1 },
    ]);
  });
  it('applyDraft gives every saved row its draft section and place', () => {
    const d = moveInto(draftOf(K01), uuid(17), uuid(18));
    const food = applyDraft(K01, d).find((c) => c.id === uuid(17));
    expect(food).toEqual(expect.objectContaining({ parent_id: uuid(18), sort_order: 1, visibility: 'package' }));
  });
});

// b#1272 numbers a new space after the highest number in the whole community (nextSortOrder), so the numbers inside a
// section are rising but not 0, 1, 2. The tree is the same as K01.
const SERVER_NUMBER: Record<string, number> = Object.fromEntries(
  ([[11, 0], [12, 1], [13, 2], [18, 3], [14, 5], [15, 6], [17, 7], [19, 8], [16, 9], [21, 10]] as const).map(([n, o]) => [uuid(n), o]),
);
const K01G = K01.map((c) => ({ ...c, sort_order: SERVER_NUMBER[c.id] }));
/** The server applying what Done sends (a space not sent keeps its section and number). */
const saveOn = (list: CoachCohort[], draft = draftOf(list)) => {
  const sent = new Map(layoutChanges(list, draft).map((r) => [r.id, r]));
  return list.map((c) => { const r = sent.get(c.id); return r ? { ...c, parent_id: r.parent_id, sort_order: r.sort_order } : c; });
};

describe('U8: the server numbers spaces across the whole community', () => {
  it('nothing moved (or moved back): nothing to send', () => {
    expect(draftRows(K01G, draftOf(K01G)).map((r) => r.cohort.id)).toEqual(draftRows(K01, draftOf(K01)).map((r) => r.cohort.id));
    expect(layoutChanges(K01G, draftOf(K01G))).toEqual([]);
    expect(layoutChanges(K01G, moveBy(moveBy(draftOf(K01G), uuid(17), -1), uuid(17), 1))).toEqual([]);
  });
  it('Move up sends the rows of that one section, numbered 0, 1, 2, and nothing from any other section', () => {
    expect(layoutChanges(K01G, moveBy(draftOf(K01G), uuid(17), -1))).toStrictEqual([
      { id: uuid(14), parent_id: uuid(13), sort_order: 0 },
      { id: uuid(17), parent_id: uuid(13), sort_order: 1 },
      { id: uuid(15), parent_id: uuid(13), sort_order: 2 },
    ]);
  });
  it('a space moved out of a section: only that space is sent', () => {
    expect(layoutChanges(K01G, moveInto(draftOf(K01G), uuid(19), null))).toStrictEqual([{ id: uuid(19), parent_id: null, sort_order: 4 }]);
  });
  it('the server, applying only what is sent, ends with exactly the draft', () => {
    let d = moveBy(draftOf(K01G), uuid(17), -1);
    d = moveInto(d, uuid(16), uuid(13));
    d = moveBy(d, uuid(12), 1);
    d = moveInto(d, uuid(21), null);
    const after = saveOn(K01G, d);
    expect(coachSpaceTree(after).map((r) => [r.cohort.id, r.parent?.id ?? null])).toEqual(draftRows(K01G, d).map((r) => [r.cohort.id, r.parent?.id ?? null]));
    expect(layoutChanges(after, draftOf(after))).toEqual([]);
  });
});

describe('U6: a newer list keeps every move', () => {
  it('a space made meanwhile goes last in its section from the server; one gone is dropped', () => {
    const moved = moveInto(draftOf(K01), uuid(17), null);
    const newer = [...K01.filter((c) => c.id !== uuid(19)), row(30, 'Recipes', { parent_id: uuid(13), sort_order: 3 })];
    const d = reconcile(moved, newer);
    expect(d.get(null)).toEqual(ids(11, 12, 13, 18, 17));
    expect(d.get(uuid(13))).toEqual(ids(14, 15, 30));
    expect(d.get(uuid(18)) ?? []).toEqual([]);
  });
  it('the spaces of a section deleted meanwhile go last at the top level', () => {
    const newer = K01.filter((c) => c.id !== uuid(18)).map((c) => (c.id === uuid(19) ? { ...c, parent_id: null, sort_order: 5 } : c));
    expect(reconcile(draftOf(K01), newer).get(null)).toEqual(ids(11, 12, 13, 19));
  });
});

describe('U7: the visibility line (l3)', () => {
  it("says the space keeps its own visibility in New space's words", () => {
    expect(keepsVisibilityLine(row(17, 'Food questions', { visibility: 'package' }))).toBe('Food questions keeps its own visibility: Included with a package.');
    expect(keepsVisibilityLine(row(12, 'Everyone'))).toBe('Everyone keeps its own visibility: All my clients.');
    expect(keepsVisibilityLine(row(19, 'Morning Mobility', { visibility: 'public' }))).toBe('Morning Mobility keeps its own visibility: Public.');
  });
  it('a members-only or unknown visibility draws no line', () => {
    expect(keepsVisibilityLine(row(40, 'Old cohort', { visibility: 'members' }))).toBeNull();
    expect(keepsVisibilityLine(row(41, 'Odd', { visibility: 'secret' }))).toBeNull();
  });
});
