/**
 * COACH-LAYOUT-DRAG-M D-U1 to D-U7: where a held row lands on Edit layout (C6CHAT-S-V2 l2; coachLayoutDrag.ts), as plain sums.
 * The held row leaves the list; the finger picks a gap between the rows that stay. Each gap offers its places, the deepest
 * first: inside the section above it, right after the row above it, right after each section that ends there. A space goes to
 * the deepest one, as the drawing has it, a section stays on its level; the finger steps out one level by going left. No
 * place breaks 3 levels, puts a section inside itself or mixes the top level (spaces first, then sections).
 *
 * Brought over from growth-project-mobile#1064 (4fce5b90) and read as new code. There a row held and let go without a move
 * could change its section (Food questions, under Weekly check-ins, fell into it): D-U2 is new and pins that it cannot.
 * Names and ids are made up.
 */
import type { SpaceItem } from '../../../components/community/SpaceTree';
import { isSection as isLayer, layerSpaces } from '../../../components/community/spaceLayers';
import type { CoachCohort } from '../../../api/coachCommunityApi';
import { applyDraft, draftOf, draftRows, moveTargets, type LayoutDraft } from '../coachLayout';
import { dropRows, landing, landings, moveToPlace, movingLine, ownPlace } from '../coachLayoutDrag';
import { visibleRows } from '../coachSpaceTree';

const uuid = (n: number) => `${String(n).padStart(8, '0')}-0000-4000-8000-000000000000`;
const row = (n: number, name: string, extra: Partial<CoachCohort> & Record<string, unknown> = {}): CoachCohort => ({
  id: uuid(n), name, member_count: 12, unread_count: 0, kind: 'chat', visibility: 'clients', parent_id: null, ...extra,
});
// Announcements, Everyone, Week 3; SPRING (Program chat, WEEKLY (Week 1, Week 2), Food questions); OPEN TO ALL (Morning
// Mobility); COACHING CORNER (DRILLS): a section that holds a section.
const L2 = [
  row(11, 'Announcements', { kind: 'announcement', sort_order: 0 }),
  row(12, 'Everyone', { sort_order: 1 }),
  row(16, 'Week 3', { sort_order: 2 }),
  row(13, 'Spring 8-week program', { kind: 'section', visibility: 'package', sort_order: 3 }),
  row(14, 'Program chat', { visibility: 'package', parent_id: uuid(13), sort_order: 0 }),
  row(15, 'Weekly check-ins', { kind: 'section', visibility: 'package', parent_id: uuid(13), sort_order: 1 }),
  row(22, 'Week 1', { visibility: 'package', parent_id: uuid(15), sort_order: 0 }),
  row(23, 'Week 2', { visibility: 'package', parent_id: uuid(15), sort_order: 1 }),
  row(17, 'Food questions', { visibility: 'package', parent_id: uuid(13), sort_order: 2 }),
  row(18, 'Open to all', { kind: 'section', visibility: 'public', sort_order: 4 }),
  row(19, 'Morning Mobility', { visibility: 'public', parent_id: uuid(18), sort_order: 0 }),
  row(20, 'Coaching corner', { kind: 'section', sort_order: 5 }),
  row(24, 'Drills', { kind: 'section', parent_id: uuid(20), sort_order: 0 }),
];
const ids = (...ns: number[]) => ns.map(uuid);
const none: ReadonlySet<string> = new Set();
const H = 48;

/** Holds space `id` and brings it `dy` down and `dx` right; every row is 48 high. */
function held(list: CoachCohort[], draft: LayoutDraft, id: string, dy: number, dx = 0, folded = none) {
  const rows = draftRows(list, draft);
  const shown = visibleRows(rows, folded);
  const from = shown.findIndex((r) => r.cohort.id === id);
  const others = dropRows(shown, id);
  const to = landing({ spots: landings(rows, draft, others, id, folded), heights: others.map(() => H), from, own: ownPlace(rows, draft, id), section: draft.has(id) }, dy, dx);
  return { ...to, others, next: moveToPlace(draft, id, to.place) };
}
const draft = draftOf(L2);
/** Held over the gap right under space `under` (0: above every row). */
const over = (n: number, under: number, dx = 0, folded = none) => {
  const shown = visibleRows(draftRows(L2, draft), folded);
  const from = shown.findIndex((r) => r.cohort.id === uuid(n));
  const gap = dropRows(shown, uuid(n)).findIndex((r) => r.cohort.id === uuid(under)) + 1;
  return held(L2, draft, uuid(n), (gap - from) * H, dx, folded);
};
const at = (n: number, under: number, dx = 0, folded = none) => {
  const { place } = over(n, under, dx, folded);
  return [place.parent, place.index];
};

/** Any community of 6 to 30 spaces, some with a saved order that mixes the top level. */
function communities(runs: number, each: (list: CoachCohort[], any: (n: number) => number) => void) {
  let seed = 20261228;
  const any = (n: number) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor((seed / 2147483648) * n); };
  for (let run = 0; run < runs; run += 1) {
    const list: CoachCohort[] = [];
    const count = 6 + any(25);
    for (let i = 0; i < count; i += 1) {
      const homes = [null, ...list.filter((c) => c.kind === 'section').filter((c) => !list.some((p) => p.id === c.parent_id && p.parent_id)).map((c) => c.id)];
      list.push(row(100 + i, `S${i}`, { kind: any(3) === 0 ? 'section' : 'chat', parent_id: homes[any(homes.length)], sort_order: any(1000) }));
    }
    each(list, any);
  }
}

describe('D-U1: the rows a held row lands between', () => {
  it('are the drawn rows without it and without anything inside it', () => {
    const rows = draftRows(L2, draft);
    expect(dropRows(rows, uuid(16)).map((r) => r.cohort.id)).toEqual(ids(11, 12, 13, 14, 15, 22, 23, 17, 18, 19, 20, 24));
    expect(dropRows(rows, uuid(13)).map((r) => r.cohort.id)).toEqual(ids(11, 12, 16, 18, 19, 20, 24));
  });
});

describe('D-U2: held and let go where it was', () => {
  it('Food questions, right under the last space of Weekly check-ins, stays in Spring; no row of the drawing changes', () => {
    for (const c of L2) expect(held(L2, draft, c.id, 0).next).toBe(draft);
  });
  it('a finger that moved less than half a row, or came back, changes nothing', () => {
    for (const c of L2) for (const dy of [-23, -7, 7, 23]) expect(held(L2, draft, c.id, dy, dy < 0 ? -39 : 15).next).toBe(draft);
  });
  it('100 communities: no row of any changes', () => {
    communities(100, (list) => {
      const d = draftOf(list);
      const folded = new Set(list.filter((c, i) => c.kind === 'section' && i % 3 === 0).map((c) => c.id));
      for (const f of [none, folded]) for (const r of visibleRows(draftRows(list, d), f)) expect(held(list, d, r.cohort.id, 0, 0, f).next).toBe(d);
    });
  });
});

describe('D-U3: the place under the finger', () => {
  it('l2: Week 3 under Week 2 goes last into Weekly check-ins, 3 of 3', () => {
    const { place, next } = over(16, 23);
    expect(place).toEqual({ parent: uuid(15), index: 2, level: 3 });
    expect(next.get(uuid(15))).toEqual(ids(22, 23, 16));
    expect(next.get(null)).toEqual(ids(11, 12, 13, 18, 20));
    expect(movingLine(next, draftRows(L2, draft), uuid(16))).toBe('Moving Week 3 into Weekly check-ins, 3 of 3');
  });
  it('the finger gone left steps out one level: Week 3 stands after Weekly check-ins, in Spring', () => {
    expect(at(16, 23, -39)).toEqual([uuid(15), 2]);
    expect(at(16, 23, -40)).toEqual([uuid(13), 2]);
    expect(at(16, 23, -400)).toEqual([uuid(13), 2]); // no further: Food questions still follows in Spring
  });
  it('dropped on an open section a space goes first inside it; on a folded one, last inside it', () => {
    expect(at(12, 18)).toEqual([uuid(18), 0]);
    expect(at(16, 24)).toEqual([uuid(24), 0]); // Drills holds nothing yet
    expect(at(12, 18, 0, new Set([uuid(18)]))).toEqual([uuid(18), 1]);
    expect(at(14, 15, 0, new Set([uuid(15)]))).toEqual([uuid(15), 2]);
    expect(at(14, 15, -40, new Set([uuid(15)]))).toEqual([uuid(13), 1]); // left: beside it
  });
  it('under a space it goes right after it, above every row first of all', () => {
    expect(at(16, 14)).toEqual([uuid(13), 1]);
    expect(at(17, 11)).toEqual([null, 1]);
    expect(at(17, 0)).toEqual([null, 0]);
  });
  it('a section among the sections keeps its level: Open to all over Spring, and back under it', () => {
    expect(over(18, 16).next.get(null)).toEqual(ids(11, 12, 16, 18, 13, 20));
    expect(over(13, 19).next.get(null)).toEqual(ids(11, 12, 16, 18, 13, 20));
    const all = new Set(ids(13, 18, 20));
    expect(over(18, 20, 0, all).next.get(null)).toEqual(ids(11, 12, 16, 13, 20, 18)); // beside a folded one, not inside
    expect(over(18, 14).next.get(uuid(13))).toEqual(ids(14, 18, 15, 17)); // between the rows of Spring there is only Spring
  });
});

describe('D-U4: refused before the finger lets go', () => {
  it('a fourth level: Coaching corner, which holds a section, finds no place inside Spring and lands before or after it', () => {
    const rows = draftRows(L2, draft);
    const others = dropRows(rows, uuid(20));
    const spots = landings(rows, draft, others, uuid(20), none);
    const taken = others.map((r, i) => [r.cohort.id, spots[i + 1].map((p) => p.parent)]).filter(([, places]) => places.length > 0);
    expect(taken).toEqual([[uuid(16), [null]], [uuid(17), [null]], [uuid(19), [null]]]);
    expect(at(20, 14)).toEqual([null, 3]);
    expect(at(20, 23)).toEqual([null, 4]);
  });
  it('a section with room for a space goes to the second level and never to the third', () => {
    const rows = draftRows(L2, draft);
    const levels = landings(rows, draft, dropRows(rows, uuid(18)), uuid(18), none).flat().map((p) => p.level);
    expect(Math.max(...levels)).toBe(2);
  });
  it('a section among the spaces of the top level: it stops at the first place under them', () => {
    expect(over(18, 0).next.get(null)).toEqual(ids(11, 12, 16, 18, 13, 20));
    expect(over(18, 11).next.get(null)).toEqual(ids(11, 12, 16, 18, 13, 20));
  });
  it('a space never stands between or under the sections of the top level', () => {
    const rows = draftRows(L2, draft);
    const tops = landings(rows, draft, dropRows(rows, uuid(12)), uuid(12), none).flat().filter((p) => p.parent === null).map((p) => p.index);
    expect(tops).toEqual([0, 1, 2]);
  });
});

describe('D-U5: the draft after a drop', () => {
  it('moves it across sections and within one; its own place, or a space that is gone, changes nothing', () => {
    const across = moveToPlace(draft, uuid(17), { parent: null, index: 1 });
    expect(across.get(null)).toEqual(ids(11, 17, 12, 16, 13, 18, 20));
    expect(across.get(uuid(13))).toEqual(ids(14, 15));
    expect(moveToPlace(draft, uuid(12), { parent: null, index: 0 }).get(null)).toEqual(ids(12, 11, 16, 13, 18, 20));
    expect(moveToPlace(draft, uuid(12), { parent: null, index: 1 })).toBe(draft);
    expect(moveToPlace(draft, 'gone', { parent: null, index: 0 })).toBe(draft);
    expect(moveToPlace(draft, uuid(12), { parent: uuid(24), index: 0 }).get(uuid(24))).toEqual(ids(12)); // an empty section
  });
});

describe('D-U6: the words of the strip', () => {
  it('the section as the coach wrote it; at the top level the spaces count among the spaces, the sections among the sections', () => {
    const rows = draftRows(L2, draft);
    expect(movingLine(moveToPlace(draft, uuid(12), { parent: uuid(13), index: 3 }), rows, uuid(12))).toBe('Moving Everyone into Spring 8-week program, 4 of 4');
    expect(movingLine(moveToPlace(draft, uuid(17), { parent: null, index: 1 }), rows, uuid(17))).toBe('Moving Food questions into Top level, 2 of 4');
    expect(movingLine(draft, rows, uuid(18))).toBe('Moving Open to all into Top level, 2 of 3');
  });
});

describe('D-U7: 100 communities, 12 drags each to anywhere', () => {
  /** The client's list, top to bottom (spaceLayers): every id with its section; one with no space in it is not drawn there. */
  const client = (list: CoachCohort[]): [string, string | null][] => {
    const { top, sections } = layerSpaces(list.filter((c) => c.kind === 'section'), list.filter((c) => c.kind !== 'section'), (c) => ({ key: c.id, label: c.name }) as never);
    const walk = (items: readonly SpaceItem[], parent: string | null): [string, string | null][] =>
      items.flatMap((i): [string, string | null][] => [[i.key, parent], ...(isLayer(i) ? walk(i.rows, i.key) : [])]);
    return walk([...top, ...sections], null);
  };
  it('no row is lost or doubled, no space sits under a third level, and the clients get the order the coach sees', () => {
    communities(100, (list, any) => {
      let d = draftOf(list);
      const all = list.map((c) => c.id).sort();
      for (let m = 0; m < 12; m += 1) {
        const folded = new Set(list.filter((c) => c.kind === 'section' && any(3) === 0).map((c) => c.id));
        const shown = visibleRows(draftRows(list, d), folded);
        const { next, place, others, gap } = held(list, d, shown[any(shown.length)].cohort.id, (any(60) - 30) * 20, any(200) - 150, folded);
        expect(gap).toBeLessThanOrEqual(others.length);
        expect([...next.values()].flat().sort()).toEqual(all);
        expect(place.level).toBeLessThanOrEqual(3);
        d = next;
      }
      const rows = draftRows(list, d);
      expect(Math.max(...rows.map((r) => r.level))).toBeLessThanOrEqual(3);
      const full = new Set(rows.filter((r) => r.cohort.kind !== 'section').flatMap((r) => r.ancestors));
      expect(client(applyDraft(list, d))).toEqual(rows.filter((r) => r.cohort.kind !== 'section' || full.has(r.cohort.id)).map((r) => [r.cohort.id, r.parent?.id ?? null]));
    });
  });
});

// The page says "Drop a space on a section to put it inside" (DECISION 8142258330, point 4). The finger comes step by step: what
// it brings is over a name when it lies on it, and the name of a section it came from below has not moved out of its way.
describe('D-U8: a space laid on the name of a folded or an empty section goes inside, from both sides', () => {
  /** Space `n` of `list` brought to `goal` (its top, among the rows that stay) in steps of 6. */
  const brought = (list: CoachCohort[], d: LayoutDraft, id: string, folded: ReadonlySet<string>, goals: number[], dx = 0) => {
    const rows = draftRows(list, d);
    const shown = visibleRows(rows, folded);
    const from = shown.findIndex((r) => r.cohort.id === id);
    const others = dropRows(shown, id);
    const field = { spots: landings(rows, d, others, id, folded), heights: others.map(() => H), from, own: ownPlace(rows, d, id), section: d.has(id) };
    let [top, to] = [from * H, landing(field, 0, dx)];
    return goals.map((goal) => {
      while (top !== goal) {
        top += Math.sign(goal - top) * Math.min(6, Math.abs(goal - top));
        to = landing(field, top - from * H, dx, to.gap);
      }
      return [to.place.parent, to.place.index];
    });
  };
  const shut15 = new Set([uuid(15)]); // rows: 11 12 16 13 14 15 17 18 19 20 24
  const from = (n: number, folded: ReadonlySet<string>, goals: number[], dx = 0) => brought(L2, draft, uuid(n), folded, goals, dx);

  it('from below, on a folded one: it stays inside until it has passed the name, and then before it', () => {
    const [on, high, past, back, again] = from(19, shut15, [5 * H, 5 * H - 20, 5 * H - 21, 5 * H + 20, 5 * H + 30]);
    expect([on, high]).toEqual([[uuid(15), 2], [uuid(15), 2]]);
    expect([past, back]).toEqual([[uuid(13), 1], [uuid(13), 1]]); // it does not flutter: the name has stepped down
    expect(again).toEqual([uuid(15), 2]);
  });
  it('from right under the name: half over it, it goes inside; left, it stands beside it again', () => {
    expect(from(17, shut15, [6 * H - 23, 5 * H + 24, 5 * H])).toEqual([[uuid(13), 2], [uuid(15), 2], [uuid(15), 2]]);
    expect(from(17, shut15, [5 * H], -40)).toEqual([[uuid(13), 2]]);
  });
  it('on an empty one, and on each of several in a row', () => {
    const list = [...L2, row(25, 'Shelf', { kind: 'section', sort_order: 6 }), row(26, 'Last', { kind: 'section', sort_order: 7 }), row(27, 'Wins', { parent_id: uuid(26) })];
    // rows: ... 20 (11th), 24, 25, 26 (14th), 27
    expect(brought(list, draftOf(list), uuid(27), none, [13 * H, 12 * H])).toEqual([[uuid(25), 0], [uuid(24), 0]]);
  });
  it('back over its old place it is back, also when that is right above a folded one', () => {
    const shut = new Set([uuid(13)]);
    expect(from(16, shut, [2 * H + 30, 2 * H])).toEqual([[uuid(13), 3], [null, 2]]);
  });
  it('no space at the top level yet: past the first name a space still goes above it', () => {
    const list = [row(13, 'Spring', { kind: 'section' }), row(14, 'Program chat', { parent_id: uuid(13) })];
    expect(brought(list, draftOf(list), uuid(14), none, [0, -20, -21])).toEqual([[uuid(13), 0], [uuid(13), 0], [null, 0]]);
  });
  it('a section is not caught by a name: Open to all brought up over a folded Spring keeps its level', () => {
    expect(from(18, new Set([uuid(13)]), [3 * H])).toEqual([[null, 3]]);
  });
  it('60 communities: every folded or empty section that Move to offers takes a space laid on its name', () => {
    let laid = 0;
    communities(60, (list) => {
      const d = draftOf(list);
      const folded = new Set(list.filter((c, i) => c.kind === 'section' && i % 2 === 0).map((c) => c.id));
      const rows = draftRows(list, d);
      const shown = visibleRows(rows, folded);
      for (const r of shown.filter((x) => x.cohort.kind !== 'section')) {
        const id = r.cohort.id;
        const at0 = shown.indexOf(r);
        const open = new Set(moveTargets(rows, id).map((x) => x.cohort.id));
        dropRows(shown, id).forEach((o, i, others) => {
          const c = o.cohort;
          if (!open.has(c.id) || others[i + 1]?.ancestors.includes(c.id)) return;
          const goal = at0 > i ? i * H : (i + 1) * H; // where the name stands before anything is held
          expect([c.name, brought(list, d, id, folded, [goal])[0][0]]).toEqual([c.name, c.id]);
          laid += 1;
        });
      }
    });
    expect(laid).toBeGreaterThan(500);
  });
});
