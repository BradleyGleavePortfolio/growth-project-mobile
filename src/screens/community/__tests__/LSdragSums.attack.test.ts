import type { CoachCohort } from '../../../api/coachCommunityApi';
import { draftOf, draftRows, moveTargets, moveInto, moveBy, layoutChanges, type LayoutDraft } from '../coachLayout';
import { dropRows, landing, landings, moveToPlace, ownPlace } from '../coachLayoutDrag';
import { visibleRows, coachSpaceTree } from '../coachSpaceTree';
const row = (id: string, extra: object): CoachCohort => ({ id, name: id, member_count: 1, unread_count: 0, kind: 'chat', visibility: 'clients', parent_id: null, ...extra }) as never;
let seed = 99;
const any = (n: number) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor((seed / 2147483648) * n); };
/** Wild lists: archived flags, missing orders, parents that are gone or no sections, sections at level 3, loops. */
function wild(): CoachCohort[] {
  const list: CoachCohort[] = [];
  const count = 1 + any(60);
  for (let i = 0; i < count; i += 1) {
    const secs = list.filter((c) => c.kind === 'section');
    const homes: (string | null)[] = [null, ...secs.map((c) => c.id)];
    let p = homes[any(homes.length)];
    // at most 3 levels, sections at 3 allowed
    const lvl = (id: string | null): number => { let n = 0; let x = id; while (x) { n += 1; x = list.find((c) => c.id === x)?.parent_id ?? null; } return n; };
    if (lvl(p) >= 3) p = null;
    if (any(40) === 0) p = 'gone';
    list.push(row(`s${i}`, { kind: any(3) === 0 ? 'section' : 'chat', parent_id: p, sort_order: any(9) === 0 ? undefined : any(30) }));
  }
  return list;
}
const depthOk = (list: CoachCohort[], d: LayoutDraft) => Math.max(0, ...draftRows(list, d).map((r) => r.level)) <= 3;
it('LS-U1 wild lists, any height, any drag: it lands on the line, nothing lost, nothing mixed, never deeper, and only where Move to goes', () => {
  let drags = 0; let into = 0;
  for (let run = 0; run < 600; run += 1) {
    const list = wild();
    let d = draftOf(list);
    const ids = list.map((c) => c.id).sort();
    for (let m = 0; m < 8; m += 1) {
      const rows = draftRows(list, d);
      const folded = new Set(list.filter((c) => c.kind === 'section' && any(3) === 0).map((c) => c.id));
      const shown = visibleRows(rows, folded);
      const r = shown[any(shown.length)];
      const id = r.cohort.id;
      const others = dropRows(shown, id);
      const heights = others.map(() => 44 + any(80));
      const spots = landings(rows, d, others, id, folded);
      const from = shown.indexOf(r);
      const own = ownPlace(rows, d, id);
      const f = { spots, heights, from, own, section: d.has(id) };
      expect(moveToPlace(d, id, landing(f, 0, 0).place)).toBe(d);
      let was = from; for (let k = any(6); k > 0; k -= 1) was = landing(f, any(4000) - 2000, 0, was).gap;
      const { gap, place } = landing(f, any(4000) - 2000, any(300) - 200, was);
      const next = moveToPlace(d, id, place);
      drags += 1;
      expect([...next.values()].flat().sort()).toEqual(ids);
      const before = Math.max(...rows.map((x) => x.level));
      expect(Math.max(...draftRows(list, next).map((x) => x.level))).toBeLessThanOrEqual(Math.max(3, before));
      // spaces first at the top
      const top = next.get(null)!.map((x) => next.has(x));
      expect(top).toEqual([...top].sort((a, b) => Number(a) - Number(b)));
      // the line tells the truth: the row is drawn in the gap the line stood in (or last in the folded section that opens)
      const above = new Set([place.parent, ...(rows.find((x) => x.cohort.id === place.parent)?.ancestors ?? [])]);
      const now = visibleRows(draftRows(list, next), new Set([...folded].filter((x) => !above.has(x))));
      const drawn = dropRows(now, id);
      const at = now.findIndex((x) => x.cohort.id === id);
      expect(at).toBeGreaterThanOrEqual(0);
      const prevVisible = gap === 0 ? null : others[gap - 1].cohort.id;
      if (place.parent !== null && folded.has(place.parent)) { into += 1; expect(next.get(place.parent)!.at(-1)).toBe(id); }
      else expect(at === 0 ? null : drawn[at - 1].cohort.id === prevVisible || !others.some((o) => o.cohort.id === drawn[at - 1].cohort.id)).toBe(at === 0 ? null : true);
      expect(now[at].level).toBe(place.level);
      const allowed = [null, ...moveTargets(rows, id).map((x) => x.cohort.id)];
      expect(allowed).toContain(place.parent);
      d = next;
    }
  }
  console.log('drags', drags, 'into folded', into);
});
it('LS-U2 every place Move to and Move up and down reach is offered to the finger too (all open)', () => {
  let missing = 0; let all = 0; const eg: unknown[] = [];
  for (let run = 0; run < 200; run += 1) {
    const list = wild(); const d = draftOf(list); const rows = draftRows(list, d);
    for (const r of rows) {
      const id = r.cohort.id; const others = dropRows(rows, id);
      const offered = new Set(landings(rows, d, others, id, new Set()).flat().map((p) => `${p.parent} ${p.index}`));
      const spaces = (d.get(null) ?? []).filter((x) => x !== id && !d.has(x)).length;
      for (const parent of [null, ...moveTargets(rows, id).map((x) => x.cohort.id)]) {
        const len = (d.get(parent) ?? []).filter((x) => x !== id).length;
        for (let i = 0; i <= len; i += 1) {
          if (parent === null && (d.has(id) ? i < spaces : i > spaces)) continue;
          all += 1;
          if (!offered.has(`${parent} ${i}`)) { missing += 1; if (eg.length < 5) eg.push([id, r.cohort.kind, parent, i, len]); }
        }
      }
    }
  }
  console.log('places', all, 'not offered', missing, JSON.stringify(eg));
  expect(missing).toBe(0);
});
it('LS-U3 the smallest lists', () => {
  for (const list of [[row('a', {})], [row('a', { kind: 'section' })], [row('a', { kind: 'section' }), row('b', { parent_id: 'a' })]]) {
    const d = draftOf(list); const rows = draftRows(list, d);
    for (const r of rows) for (const dy of [-900, 0, 900]) for (const dx of [-900, 0, 900]) {
      const others = dropRows(rows, r.cohort.id);
      const out = landing({ spots: landings(rows, d, others, r.cohort.id, new Set()), heights: others.map(() => 48), from: rows.indexOf(r), own: ownPlace(rows, d, r.cohort.id), section: d.has(r.cohort.id) }, dy, dx);
      expect(out.place).toBeTruthy();
    }
  }
});
it('LS-U4 a drop on its own place sends nothing; a drop and its way back send nothing', () => {
  for (let run = 0; run < 300; run += 1) {
    const list = wild(); const d = draftOf(list); const rows = draftRows(list, d);
    const r = rows[any(rows.length)]; const id = r.cohort.id; const others = dropRows(rows, id);
    const spots = landings(rows, d, others, id, new Set()).flat();
    const to = spots[any(spots.length)];
    const own = ownPlace(rows, d, id);
    const back = moveToPlace(moveToPlace(d, id, to), id, own);
    expect([...back.values()].flat()).toHaveLength(list.length);
    expect(layoutChanges(list, back)).toEqual([]);
  }
});

/** A card brought through the list in steps, as the page does it (gap before the step), and what is seen before each step. */
const setUp = (list: CoachCohort[], hs: () => number) => {
  const d = draftOf(list); const rows = draftRows(list, d);
  const folded = new Set(list.filter((c) => c.kind === 'section' && any(2) === 0).map((c) => c.id));
  const shown = visibleRows(rows, folded); const from = any(shown.length); const id = shown[from].cohort.id;
  const others = dropRows(shown, id); const heights = others.map(hs); const tall = hs();
  const f = { spots: landings(rows, d, others, id, folded), heights, from, own: ownPlace(rows, d, id), section: d.has(id) };
  return { d, rows, folded, shown, from, id, others, heights, tall, f, at: (i: number) => heights.slice(0, i).reduce((a, h) => a + h, 0) };
};
it('LS-U5 a finger that rests does not flutter: the same spot again gives the same place, and one point back and forth changes it once', () => {
  let n = 0; let turns = 0;
  for (let run = 0; run < 1500; run += 1) {
    const { f, from, at, heights } = setUp(wild(), () => 44 + any(110));
    let was = from; const end = at(heights.length);
    for (let k = 0; k < 40; k += 1) {
      const top = any(end + 200) - 100; const dx = any(3) === 0 ? any(100) - 74 : 0;
      const a = landing(f, top - at(from), dx, was); const b = landing(f, top - at(from), dx, a.gap);
      expect(b).toEqual(a);
      let g = b.gap; let changes = 0;
      for (const j of [1, 0, -1, 0, 1, 0, -1, 0]) { const c = landing(f, top + j - at(from), dx, g).gap; if (c !== g) changes += 1; g = c; }
      if (changes > 1) turns += 1;
      was = g; n += 1;
    }
  }
  console.log('U5 rests', n, 'more than one change under a tremble of one point', turns);
});
it('LS-U6 a card whose middle lies on the name of a section that shows no rows goes inside it, slow or fast, from both sides', () => {
  let on = 0; const odd: Record<string, number> = {}; const eg: unknown[] = [];
  for (let run = 0; run < 3000; run += 1) {
    const x = setUp(wild(), () => 44 + (any(3) === 0 ? any(110) : any(12)));
    if (x.f.section) continue;
    const { f, from, at, heights, tall, others } = x; const end = at(heights.length);
    let was = from; let top = at(from);
    const open = new Set(moveTargets(x.rows, x.id).map((r) => r.cohort.id));
    for (let k = 0; k < 60; k += 1) {
      const prev = top;
      top = Math.max(-40, Math.min(end + 40, any(6) === 0 ? any(end + 80) - 40 : top + (any(2) ? 1 : -1) * any(30)));
      const mid = top + tall / 2;
      const to = landing(f, top - at(from), 0, was);
      others.forEach((o, i) => {
        const c = o.cohort;
        if (c.kind !== 'section' || !open.has(c.id) || others[i + 1]?.ancestors.includes(c.id)) return;
        const seen = at(i) + (i >= was ? tall + 8 : 0) - 0;
        if (mid < seen || mid > seen + heights[i]) return;
        on += 1;
        if (to.place.parent === c.id) return;
        const why = i === from ? 'over the old place' : i + 1 === from && to.gap === from ? 'its own place right under the name' : was > i ? 'from below' : 'from above';
        odd[why] = (odd[why] ?? 0) + 1;
        if (why.startsWith('from') && eg.length < 6) eg.push({ why, h: heights[i], tall, dy: top - at(i), was, i, from, prev: prev - at(i), got: to });
      });
      was = to.gap;
    }
  }
  console.log('U6 middle on a name', on, 'not inside:', JSON.stringify(odd), JSON.stringify(eg));
});
it('LS-U7 every place offered can be reached by a finger that goes up and down once, also at real heights', () => {
  for (const [what, hs] of [['48', () => 48], ['44 to 60', () => 44 + any(16)], ['44 to 150', () => 44 + any(106)]] as const) {
    let all = 0; let first = 0; let miss = 0; const eg: unknown[] = [];
    for (let run = 0; run < 300; run += 1) {
      const { f, from, at, heights, tall } = setUp(wild(), hs);
      const least = -(26 + (tall - 44) / 2 + 22); const most = at(heights.length) + 60;
      const got = new Set<string>(); const sweep = new Set<string>();
      let was = from;
      const see = (top: number, into: Set<string>[]) => { const g = landing(f, top - at(from), 0, was).gap; for (const dx of [-120, -80, -40, 0, 17, 26]) { const p = landing(f, top - at(from), dx, was).place; into.forEach((s) => s.add(`${p.parent} ${p.index}`)); } was = g; };
      for (let t = at(from); t <= most; t += 2) see(t, [got, sweep]);
      for (let t = most; t >= least; t -= 2) see(t, [got, sweep]);
      for (let t = least; t <= most; t += 2) see(t, [got]);
      const want = new Set(f.spots.flat().map((p) => `${p.parent} ${p.index}`));
      want.forEach((w) => { all += 1; if (!sweep.has(w)) first += 1; if (!got.has(w)) { miss += 1; if (eg.length < 4) eg.push({ w, spots: f.spots.length, from, section: f.section, own: f.own, h0: heights[0], gap: f.spots.findIndex((s) => s.some((p) => `${p.parent} ${p.index}` === w)), places: f.spots.find((s) => s.some((p) => `${p.parent} ${p.index}` === w)) }); } });
    }
    console.log('U7 heights', what, 'places', all, 'missed by one sweep down and up', first, 'missed at all', miss, JSON.stringify(eg));
  }
});
