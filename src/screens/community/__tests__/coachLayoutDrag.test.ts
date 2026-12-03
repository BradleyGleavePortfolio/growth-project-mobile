/**
 * COACH-LAYOUT-DRAG-M D-U1 to D-U6: where a dragged row lands on Edit layout (C6CHAT-S-V2 l2; coachLayoutDrag.ts). The
 * lifted row leaves a gap between the other drawn rows; the row above the gap decides the place: none is the top of the
 * top level, an open section takes it first inside, a space or a folded section takes it right after itself. No place
 * breaks 3 levels or puts a section inside itself. Names and ids are made up; l1's layers (Week 3 last at the top level).
 */
import { draftOf, draftRows } from '../coachLayout';
import { dropPlace, dropRows, moveToPlace, movingLine, nearestGap } from '../coachLayoutDrag';
import { visibleRows } from '../coachSpaceTree';
import type { CoachCohort } from '../../../api/coachCommunityApi';

const uuid = (n: number) => `${String(n).padStart(8, '0')}-0000-4000-8000-000000000000`;
const row = (n: number, name: string, extra: Partial<CoachCohort> & Record<string, unknown> = {}): CoachCohort => ({
  id: uuid(n), name, member_count: 12, unread_count: 0, kind: 'chat', visibility: 'clients', parent_id: null, ...extra,
});
// l1: Announcements, Everyone, SPRING 8-WEEK PROGRAM (Program chat, WEEKLY CHECK-INS (Week 1, Week 2), Food questions),
// OPEN TO ALL (Morning Mobility), Week 3; plus COACHING CORNER holding the section DRILLS (two levels high).
const L1 = [
  row(11, 'Announcements', { kind: 'announcement', sort_order: 0 }),
  row(12, 'Everyone', { sort_order: 1 }),
  row(13, 'Spring 8-week program', { kind: 'section', visibility: 'package', sort_order: 2 }),
  row(14, 'Program chat', { visibility: 'package', parent_id: uuid(13), sort_order: 0 }),
  row(15, 'Weekly check-ins', { kind: 'section', visibility: 'package', parent_id: uuid(13), sort_order: 1 }),
  row(22, 'Week 1', { visibility: 'package', parent_id: uuid(15), sort_order: 0 }),
  row(23, 'Week 2', { visibility: 'package', parent_id: uuid(15), sort_order: 1 }),
  row(17, 'Food questions', { visibility: 'package', parent_id: uuid(13), sort_order: 2 }),
  row(18, 'Open to all', { kind: 'section', visibility: 'public', sort_order: 3 }),
  row(19, 'Morning Mobility', { visibility: 'public', parent_id: uuid(18), sort_order: 0 }),
  row(16, 'Week 3', { sort_order: 4 }),
  row(20, 'Coaching corner', { kind: 'section', sort_order: 5 }),
  row(24, 'Drills', { kind: 'section', parent_id: uuid(20), sort_order: 0 }),
];
const ids = (...ns: number[]) => ns.map(uuid);
const draft = draftOf(L1);
const rows = draftRows(L1, draft);
const none: ReadonlySet<string> = new Set();
/** Lift space n and drop it in gap k of the rows drawn without it (folded: sections shut). */
const drop = (n: number, k: number, folded = none) => {
  const shown = visibleRows(rows, folded);
  return dropPlace(rows, draft, dropRows(shown, uuid(n)), k, uuid(n), folded);
};
const gapAfter = (n: number, lifted: number, folded = none) =>
  dropRows(visibleRows(rows, folded), uuid(lifted)).findIndex((r) => r.cohort.id === uuid(n)) + 1;

describe('D-U1: the rows a lifted row lands between', () => {
  it('are the drawn rows without it and without anything inside it', () => {
    expect(dropRows(rows, uuid(16)).map((r) => r.cohort.id)).toEqual(ids(11, 12, 13, 14, 15, 22, 23, 17, 18, 19, 20, 24));
    expect(dropRows(rows, uuid(13)).map((r) => r.cohort.id)).toEqual(ids(11, 12, 18, 19, 16, 20, 24));
  });
});

describe('D-U2: the gap nearest the lifted row', () => {
  it('starts where it was and follows the finger by each row height, never past either end', () => {
    const hs = [48, 70, 48, 48];
    expect(nearestGap(hs, 118, 0)).toBe(2);
    expect(nearestGap(hs, 118, -60)).toBe(1);
    expect(nearestGap(hs, 118, -100)).toBe(0);
    expect(nearestGap(hs, 118, 40)).toBe(3);
    expect(nearestGap(hs, 118, 2000)).toBe(4);
    expect(nearestGap(hs, 118, -2000)).toBe(0);
  });
});

describe('D-U3: the row above the gap decides the place', () => {
  it('l2: Week 3 dropped under Week 2 goes last into Weekly check-ins (3 of 3)', () => {
    const place = drop(16, gapAfter(23, 16));
    expect(place).toEqual({ parent: uuid(15), index: 2 });
    const moved = moveToPlace(draft, uuid(16), place);
    expect(moved.get(uuid(15))).toEqual(ids(22, 23, 16));
    expect(moved.get(null)).toEqual(ids(11, 12, 13, 18, 20));
    expect(movingLine(moved, rows, uuid(16))).toBe('Moving Week 3 into Weekly check-ins, 3 of 3');
  });
  it('dropping a space on an open section puts it first inside it', () => {
    expect(drop(12, gapAfter(18, 12))).toEqual({ parent: uuid(18), index: 0 });
    expect(drop(16, gapAfter(15, 16))).toEqual({ parent: uuid(15), index: 0 });
  });
  it('under a space it goes right after that space among its siblings', () => {
    expect(drop(16, gapAfter(14, 16))).toEqual({ parent: uuid(13), index: 1 });
    expect(drop(17, gapAfter(12, 17))).toEqual({ parent: null, index: 2 });
  });
  it('with no row above it goes first at the top level, read as "Top level"', () => {
    const place = drop(14, 0);
    expect(place).toEqual({ parent: null, index: 0 });
    expect(movingLine(moveToPlace(draft, uuid(14), place), rows, uuid(14))).toBe('Moving Program chat into Top level, 1 of 7');
  });
  it('under a folded section it goes beside it, not inside', () => {
    const shut = new Set([uuid(18)]);
    expect(drop(12, gapAfter(18, 12, shut), shut)).toEqual({ parent: null, index: 3 });
  });
});

describe('D-U4: never a fourth level, never inside itself', () => {
  it('a section holding a section dropped deep steps out beside the section it would break', () => {
    // Inside Weekly check-ins (level 2) Coaching corner would sit at 3 and Drills at 4: it lands after Weekly check-ins.
    expect(drop(20, gapAfter(22, 20))).toEqual({ parent: uuid(13), index: 2 });
    // At the top level of Spring it is fine: level 2, Drills 3.
    expect(drop(20, gapAfter(14, 20))).toEqual({ parent: uuid(13), index: 1 });
  });
  it('a section is never offered a gap inside itself', () => {
    expect(dropRows(rows, uuid(15)).some((r) => r.ancestors.includes(uuid(15)))).toBe(false);
  });
});

describe('D-U5: the draft after a drop', () => {
  it('moves it across sections and within one, and its own place again changes nothing', () => {
    const across = moveToPlace(draft, uuid(17), { parent: null, index: 1 });
    expect(across.get(null)).toEqual(ids(11, 17, 12, 13, 18, 16, 20));
    expect(across.get(uuid(13))).toEqual(ids(14, 15));
    expect(moveToPlace(draft, uuid(12), { parent: null, index: 0 }).get(null)).toEqual(ids(12, 11, 13, 18, 16, 20));
    expect(moveToPlace(draft, uuid(12), { parent: null, index: 1 })).toBe(draft);
    expect(moveToPlace(draft, uuid(22), { parent: uuid(15), index: 0 })).toBe(draft);
    expect(moveToPlace(draft, 'gone', { parent: null, index: 0 })).toBe(draft);
  });
  it('puts a space into an empty section', () => {
    const into = moveToPlace(draft, uuid(12), { parent: uuid(24), index: 0 });
    expect(into.get(uuid(24))).toEqual(ids(12));
    expect(movingLine(into, rows, uuid(12))).toBe('Moving Everyone into Drills, 1 of 1');
  });
});

describe('D-U6: the spoken line', () => {
  it('names the section as the coach wrote it, never in capitals', () => {
    const moved = moveToPlace(draft, uuid(12), { parent: uuid(13), index: 3 });
    expect(movingLine(moved, rows, uuid(12))).toBe('Moving Everyone into Spring 8-week program, 4 of 4');
  });
});
